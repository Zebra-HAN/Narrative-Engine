// Retired short projects still open through the existing-draft action.
async function openLegacyShort(page) {
  await page.evaluate(() => {
    const key = 'narrative_blueprint_draft_v1:new:short';
    if (localStorage.getItem(key)) return;
    const { version, phases } = SHORT_STORY_BLUEPRINT;
    const now = new Date().toISOString();
    localStorage.setItem(key, JSON.stringify({ id: crypto.randomUUID(), type: 'short', title: '', version,
      memo: '', values: {}, omitted: {}, connections: {}, review: {},
      pages: Object.fromEntries(phases.filter(phase => phase.pages).map(phase => [phase.id, phase.pages])),
      createdAt: now, updatedAt: now }));
  });
  await page.getByRole('button', { name: '재미의 설계', exact: true }).click();
  await page.getByRole('button', { name: '기존 7단계 초안', exact: true }).click();
}

module.exports = { openLegacyShort };
