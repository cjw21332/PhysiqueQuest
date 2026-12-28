import { expect } from '@playwright/test';

export async function expectPalette(page) {
  await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' });
  const unexpected = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i')), allowed = new Set(['255,255,255', '0,0,0']);
    for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) if (rule.selectorText?.startsWith(':root')) for (const name of rule.style) {
      if (!name.startsWith('--')) continue;
      probe.style.color = ''; probe.style.color = `var(${name})`;
      const token = getComputedStyle(probe).color.match(/[\d.]+/g)?.slice(0, 3).join(',');
      if (CSS.supports('color', rule.style.getPropertyValue(name).trim())) allowed.add(token);
    }
    probe.remove();
    const issues = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || el.matches(':hover') || el.closest('nextjs-portal, .google-auth-mark, .badge-crest, .qx-medal')) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const style = getComputedStyle(el);
      const properties = ['backgroundColor'];
      if (el instanceof SVGElement || [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) properties.push('color');
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
        if (parseFloat(style[`border${side}Width`]) > 0 && !['none', 'hidden'].includes(style[`border${side}Style`])) properties.push(`border${side}Color`);
      }
      for (const prop of properties) {
        let channels = style[prop].match(/[\d.]+/g)?.map(Number);
        // color-mix() computes to color(srgb r g b / a) with 0-1 channels; scale to 0-255 before comparing.
        if (channels && style[prop].startsWith('color(srgb')) channels = [...channels.slice(0, 3).map(value => Math.round(value * 255)), ...channels.slice(3)];
        if (!channels || channels.length === 4 && channels[3] === 0) continue;
        if (!allowed.has(channels.slice(0, 3).join(','))) issues.push(`${el.tagName}.${el.classList.value}: ${prop}=${style[prop]}`);
      }
    }
    return [...new Set(issues)].slice(0, 35);
  });
  expect(unexpected, 'Visible UI uses the documented palette').toEqual([]);
}

export async function expectReferenceLayout(page, selectors) {
  await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' });
  const boxes = await page.evaluate(selectors => selectors.map(selector => {
    const element = document.querySelector(selector);
    if (!element) throw new Error(`Missing layout element: ${selector}`);
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { selector, width: rect.width, height: rect.height, font: style.fontFamily, viewport: innerWidth };
  }), selectors);
  for (const box of boxes) {
    expect(box.width, box.selector).toBeGreaterThan(0);
    expect(box.height, box.selector).toBeGreaterThan(0);
    expect(box.width, box.selector).toBeLessThanOrEqual(box.viewport + 1);
    expect(box.font, box.selector).toContain('Inter');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

export async function expectHomeBack(page) {
  const back = page.getByRole('button', { name: 'Back to Home', exact: true });
  await back.scrollIntoViewIfNeeded();
  await expect(back).toBeVisible();
  const button = await back.boundingBox();
  const heading = await page.locator('.section-back-title h2, .hm-pagehead h1, .hm-pagehead h2').first().boundingBox();
  expect(button.x + button.width).toBeLessThanOrEqual(heading.x);
  expect(button.width).toBeGreaterThanOrEqual(44);
}

/** Setup asks one question per screen. Answers them in order from the one on screen; stops on the question named `until`. */
export async function answerSetup(page, until, { equipment = /^Dumbbell/, days = ['Monday'], duration = /^30 min/, skip = false } = {}) {
  const press = name => page.getByRole('button', { name }).click();
  const questions = [
    ['How old are you?', () => page.getByLabel('Age', { exact: true }).fill('24')],
    ['What is your gender?', () => page.getByRole('button', { name: 'Male', exact: true }).click()],
    ['How tall are you?', () => page.getByLabel('Height', { exact: true }).fill('180')],
    ['How much do you weigh?', () => page.getByLabel('Weight', { exact: true }).fill('75')],
    ['How active are you?', () => press(/^Moderate/)],
    ['Add your measurements?', null],
    ['What’s your main goal?', () => press(/^Build muscle/)],
    ['Do you have a target weight?', null],
    ['What equipment can you use?', () => press(equipment)],
    ['How long is a workout?', () => press(duration)],
    ['Any health conditions?', null],
    ['How many days can you train?', () => press('3 days')],
    // The count fills in days; set exactly the ones asked for.
    ['Which days?', async () => {
      const group = page.getByRole('group', { name: 'Training days' });
      for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
        const button = group.getByRole('button', { name: day });
        if ((await button.getAttribute('aria-pressed') === 'true') !== days.includes(day)) await button.click();
      }
    }],
    ['Emergency contact', () => {}],
  ];
  const heading = page.getByRole('region', { name: /^Setup, question/ }).getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  for (let index = questions.findIndex(([title]) => title === until); ;) {
    const title = await heading.textContent(), at = questions.findIndex(([name]) => name === title);
    expect(at, title).toBeGreaterThanOrEqual(0);
    if (at >= index) return;
    if (questions[at][1]) await questions[at][1]();
    await page.getByRole('button', { name: !questions[at][1] && skip ? 'Skip' : 'Continue', exact: true }).click();
    await expect(heading).not.toHaveText(title);
  }
}
