// Video 5: water and wells (guide 3.9)
import { newBoreholeWithLayers } from './_common.mjs';
const cell = (sheet, r, c) => `.dgrid[data-sheet="${sheet}"] input[data-r="${r}"][data-c="${c}"], .dgrid[data-sheet="${sheet}"] select[data-r="${r}"][data-c="${c}"]`;
export default {
  title: 'Water and wells',
  subtitle: 'Groundwater readings, dry on completion and the standpipe',
  recap: ['Each reading has a kind, a depth and where it was measured from', 'Tick Dry upon completion when no water came in', 'Fill typical completion draws a standard well in one click'],
  async setup({ js }) { await js(`${newBoreholeWithLayers} S.dtab = 'ww'; renderView(true); await w(300);`); },
  async run({ caption, settle, click, type, wait, focus, js }) {
    const put = async (r, c, text) => { await click(cell('water', r, c), { selectAll: true, pause: 150 }); await type(text); };
    await caption('**Water & well** holds the groundwater readings and the standpipe.');
    await settle();
    await caption('Add a reading: its kind, the depth to water, and where you measured from.');
    await click('[data-gadd="water"]', { pause: 900 });
    await focus('.dgrid[data-sheet="water"]', 30);
    await put(0, 2, '2.8');
    await settle(500);
    await caption('Depth below ground and the water elevation are worked out, and the level draws on the log.');
    await settle(700);
    await focus(null);
    await caption('No water? Tick **Dry upon completion** instead. **Slough** records caving.');
    await focus('#f-gwNone', 120);
    await wait(1200);
    await focus(null);

    await caption('For a monitoring well, tick **Installed**.');
    await click('#f-well-installed', { pause: 1000 });
    await focus('#wf-name', 220);
    await caption('Enter the stick-up and the slotted interval.');
    await click('#wf-stickup', { selectAll: true }); await type('0.85');
    await click('#wf-screenTop', { selectAll: true }); await type('1.5');
    await click('#wf-screenBottom', { selectAll: true }); await type('4.5');
    await click('#wf-depth', { selectAll: true }); await type('4.5');
    await settle();
    await focus(null);
    await caption('**Fill typical completion** adds the sand pack, the bentonite seal and the surface finish.');
    await click('[data-act="typical-ann"]', { pause: 1400 });
    await settle();
    await caption('The well draws beside the soil column, screen and seals included.');
    await click('text=Full log', { pause: 2200 });
    await settle(900);
  },
};
