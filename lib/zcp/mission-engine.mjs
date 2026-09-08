import { buildExecutiveView, buildTechnicalView, validateExecutiveExplanation } from '../jarvis/executive-explanation.mjs';

export const POLICY_CLASS = Object.freeze({
  AUTO_EXECUTE: 'AUTO_EXECUTE',
  GATE_CONTROLLED: 'GATE_CONTROLLED',
  HUMAN_APPROVAL: 'HUMAN_APPROVAL'
});

export const TERMINAL_STATE = Object.freeze({
  MISSION_COMPLETE: 'MISSION_COMPLETE',
  EARLY_STOP: 'EARLY_STOP',
  BLOCKED: 'BLOCKED',
  HUMAN_APPROVAL_REQUIRED: 'HUMAN_APPROVAL_REQUIRED',
  FAILED_CRITICAL_GATE: 'FAILED_CRITICAL_GATE'
});

const RUNNING_STATES = Object.freeze([
  'QUEUED',
  'RUNNING',
  'EVIDENCE_READY',
  'GATE_EVALUATION',
  'PERSISTED',
  'NEXT_ACTION_SELECTED'
]);

export class ZcpMissionEngine {
  constructor({ handlers = {}, gateEvaluator, persistence, auditSink } = {}) {
    this.handlers = handlers;
    this.gateEvaluator = gateEvaluator || (async () => ({ pass: true }));
    this.persistence = persistence || { async save() {} };
    this.auditSink = auditSink || { async append() {} };
    this.executedKeys = new Set();
  }

  async audit(mission, state, details = {}) {
    const event = { mission_id: mission.mission_id, state, at: new Date().toISOString(), ...details };
    mission.trace.push(event);
    await this.auditSink.append(event);
  }

  validateAction(action) {
    if (!action?.action_id || !action?.policy_class || !action?.idempotency_key || !action?.action_type) {
      throw new Error('ZCP_ACTION_CONTRACT_INVALID');
    }
    if (!Object.values(POLICY_CLASS).includes(action.policy_class)) {
      throw new Error('ZCP_POLICY_CLASS_INVALID');
    }
    const jeel = validateExecutiveExplanation(action);
    if (!jeel.pass) {
      const error = new Error(jeel.reason);
      error.details = jeel;
      throw error;
    }
  }

  async run(mission, { approvals = {} } = {}) {
    if (!mission?.mission_id || !Array.isArray(mission.actions)) throw new Error('ZCP_MISSION_CONTRACT_INVALID');
    mission.trace ||= [];
    mission.metrics ||= { manual_continuations: 0, duplicate_executions: 0 };
    mission.state ||= 'QUEUED';
    await this.audit(mission, 'QUEUED');

    while (mission.cursor < mission.actions.length) {
      const action = mission.actions[mission.cursor];
      this.validateAction(action);
      mission.current_next_action = {
        action_id: action.action_id,
        action_type: action.action_type,
        action_class: action.action_class,
        policy_class: action.policy_class,
        executive_view: buildExecutiveView(action),
        technical_view: buildTechnicalView(action)
      };
      mission.current_executive_view = mission.current_next_action.executive_view;
      mission.current_technical_view = mission.current_next_action.technical_view;
      await this.audit(mission, 'EXECUTIVE_EXPLANATION_READY', {
        action_id: action.action_id,
        action_class: action.action_class,
        policy_class: action.policy_class,
        user_intervention: action.user_intervention
      });

      if (action.policy_class === POLICY_CLASS.HUMAN_APPROVAL && approvals[action.action_id] !== true) {
        mission.state = TERMINAL_STATE.HUMAN_APPROVAL_REQUIRED;
        await this.persistence.save(mission);
        await this.audit(mission, mission.state, { action_id: action.action_id });
        return mission;
      }

      if (this.executedKeys.has(action.idempotency_key)) {
        mission.metrics.duplicate_executions += 1;
        mission.state = TERMINAL_STATE.FAILED_CRITICAL_GATE;
        await this.persistence.save(mission);
        await this.audit(mission, mission.state, { action_id: action.action_id, reason: 'DUPLICATE_EXECUTION_BLOCKED' });
        return mission;
      }

      mission.state = 'RUNNING';
      await this.audit(mission, 'RUNNING', { action_id: action.action_id });
      const handler = this.handlers[action.action_type];
      if (!handler) {
        mission.state = TERMINAL_STATE.BLOCKED;
        await this.persistence.save(mission);
        await this.audit(mission, mission.state, { action_id: action.action_id, reason: 'HANDLER_NOT_FOUND' });
        return mission;
      }

      this.executedKeys.add(action.idempotency_key);
      const evidence = await handler({ mission, action });
      mission.state = 'EVIDENCE_READY';
      await this.audit(mission, 'EVIDENCE_READY', { action_id: action.action_id, evidence_status: evidence?.status || 'UNKNOWN' });
      mission.state = 'GATE_EVALUATION';
      await this.audit(mission, 'GATE_EVALUATION', { action_id: action.action_id });
      const gate = await this.gateEvaluator({ mission, action, evidence });

      if (!gate?.pass) {
        mission.state = gate?.critical === false ? TERMINAL_STATE.BLOCKED : TERMINAL_STATE.FAILED_CRITICAL_GATE;
        mission.last_gate = gate;
        await this.persistence.save(mission);
        await this.audit(mission, mission.state, { action_id: action.action_id, reason: gate?.reason || 'GATE_FAILED' });
        return mission;
      }

      mission.results ||= {};
      mission.results[action.action_id] = {
        evidence,
        gate,
        executive_view: buildExecutiveView(action),
        technical_view: buildTechnicalView(action)
      };
      mission.state = 'PERSISTED';
      await this.persistence.save(mission);
      await this.audit(mission, 'PERSISTED', { action_id: action.action_id });

      mission.cursor += 1;
      if (mission.cursor < mission.actions.length) {
        mission.state = 'NEXT_ACTION_SELECTED';
        await this.audit(mission, 'NEXT_ACTION_SELECTED', { next_action_id: mission.actions[mission.cursor].action_id });
        continue;
      }
    }

    mission.state = TERMINAL_STATE.MISSION_COMPLETE;
    mission.current_next_action = null;
    await this.persistence.save(mission);
    await this.audit(mission, mission.state);
    return mission;
  }
}

export function createMission({ mission_id, actions }) {
  return {
    mission_id,
    contract: 'ZCP-PC-v1+JEEL-v1',
    next_action_contract: 'JEEL-NEXT-ACTION-v1',
    actions,
    cursor: 0,
    state: RUNNING_STATES[0],
    current_next_action: null,
    current_executive_view: null,
    current_technical_view: null,
    trace: [],
    results: {},
    metrics: { manual_continuations: 0, duplicate_executions: 0 }
  };
}
