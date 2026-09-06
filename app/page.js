export default function Home() {
  return (
    <main style={{fontFamily:"system-ui",padding:32,maxWidth:900}}>
      <h1>AIO Prop Control Plane</h1>
      <p>Development control plane. Runtime health: <code>/api/health/live</code>.</p>
      <p>AIO Prop live synchronization: <code>/api/sync-status?build=&lt;build-id&gt;</code>.</p>
    </main>
  );
}
