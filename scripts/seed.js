const base = new URL(process.env.ROCKY_DEMO_URL ?? 'http://127.0.0.1:3001');
if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) {
  throw new Error('Seed requires a loopback Wrangler demo.');
}
const read = async path => {
  const response = await fetch(new URL(path, base), { redirect: 'error' });
  if (!response.ok) throw new Error(`Local request failed with status ${response.status}`);
  return response.json();
};
const before = await read('/api/snapshot');
if (!before.demo) throw new Error('Start the mock demo before seeding.');
const slot = 600000;
const windowEnd = Math.floor(Date.now() / slot) * slot;
const decisionCycle = 7200000;
if (!before.world) {
  const beginning = Math.floor(windowEnd / decisionCycle) * decisionCycle - decisionCycle * 11;
  for (let time = beginning; time <= windowEnd; time += decisionCycle) {
    await tick(time);
    if (time + slot < windowEnd) await tick(time + slot);
  }
  await tick(windowEnd);
}
const { world, activity, diary, research, gallery } = await read('/api/snapshot');
console.log(`Demo at ${world.created_at}: ${activity.length} recent activities, ${diary.length} diary entries, ${research.length} notes, ${gallery.length} projects.`);

async function tick(time) {
  const result = await read(`/cdn-cgi/local/scheduled?format=json&cron=*/10+*+*+*+*&time=${time}`);
  if (result.outcome !== 'ok') throw new Error(`Scheduled tick failed: ${result.outcome}`);
}
