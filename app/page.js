import { GET as runWave2AuthClosure } from "./api/wave2-auth-closure/route";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }) {
  const params = await searchParams;
  if (params?.wave2 === "auth-closure") {
    const response = await runWave2AuthClosure();
    const text = await response.text();
    return (
      <main style={{fontFamily:"ui-monospace,monospace",padding:24,maxWidth:1100,whiteSpace:"pre-wrap",wordBreak:"break-word"}}>
        <h1>AIO Prop — Wave 2 Auth Closure</h1>
        <pre>{text}</pre>
      </main>
    );
  }
  return (
    <main style={{fontFamily:"system-ui",padding:32,maxWidth:900}}>
      <h1>AIO Prop Control Plane</h1>
      <p>Development control plane. Runtime health: <code>/api/health/live</code>.</p>
      <p>AIO Prop live synchronization: <code>/api/sync-status?build=&lt;build-id&gt;</code>.</p>
    </main>
  );
}
