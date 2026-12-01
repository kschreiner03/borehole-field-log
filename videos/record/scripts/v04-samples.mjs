// Video 4: samples, SPT and tests (guide 3.6, 3.7, 3.8)
import { newBoreholeWithLayers } from './_common.mjs';
const cell = (sheet, r, c) => `.dgrid[data-sheet="${sheet}"] input[data-r="${r}"][data-c="${c}"]`;
export default {
  title: 'Samples, SPT and tests',
  subtitle: 'Samples with blow counts, field tests, VOC readings and observations',
  recap: ['Add sample names it and sets the split spoon for you', 'N is worked out from the blow counts', 'Tests and observations draw on the log at their depths'],
  async setup({ js }) { await js(`${newBoreholeWithLayers} S.dtab = 'samples'; renderView(true); await w(300);`); },
  async run({ caption, settle, click, type, wait, focus }) {
    const put = async (sheet, r, c, text) => { await click(cell(sheet, r, c), { selectAll: true, pause: 150 }); await type(text); };
    await caption('On **Samples & lab**, **Add sample** starts a row with the next name and a split spoon.');
    await focus('.sec[data-t="samples"]', 20);
    await click('[data-act="s-add"]', { pause: 900 });
    await settle();
    await caption('Type the depth, what it\'s for, and the blows for each 150 millimetres.');
    await put('samples', 0, 0, '0.75');
    await put('samples', 0, 3, 'BTEX, PHC F1-F4');
    await put('samples', 0, 4, '4');
    await put('samples', 0, 5, '7');
    await put('samples', 0, 6, '9');
    await settle();
    await caption('**N** is worked out for you: the second and third counts added together.');
    await settle(600);
    await caption('The next sample goes in the same way.');
    await click('[data-act="s-add"]', { pause: 900 });
    await put('samples', 1, 0, '1.50');
    await put('samples', 1, 4, '6');
    await put('samples', 1, 5, '10');
    await put('samples', 1, 6, '13');
    await settle();
    await focus(null);
    await caption('Samples and the SPT graph draw on the log at their depths.');
    await settle(900);

    await caption('**Field & lab tests** line up with each sample: water content, limits, penetrometer and **VOC** in ppm.');
    await focus('.dgrid[data-sheet="tests"]', 30);
    await put('tests', 0, 2, '18.5');
    await put('tests', 0, 3, '16');
    await put('tests', 0, 4, '34');
    await put('tests', 0, 6, '150');
    await put('tests', 0, 9, '420');
    await settle();
    await caption('The plasticity index and the lab class are worked out for you.');
    await settle(700);
    await focus(null);

    await caption('**Observations** live on the Soil tab, at one depth or over a range: odour, staining, sheen, seepage.');
    await click('.dtabs [data-dtab="soil"]', { pause: 900 });
    await click('[data-gadd="obs"]', { pause: 800 });
    await focus('.dgrid[data-sheet="obs"]', 30);
    await put('obs', 0, 0, '2.2');
    await put('obs', 0, 1, '3.0');
    await put('obs', 0, 2, 'Odour');
    await put('obs', 0, 3, 'Moderate');
    await put('obs', 0, 4, 'hydrocarbon');
    await settle(600);
    await focus(null);
    await caption('The **Full log** brings it together: samples, blows, VOC and the odour, each at its depth.');
    await click('text=Full log', { pause: 2200 });
    await settle(900);
  },
};
