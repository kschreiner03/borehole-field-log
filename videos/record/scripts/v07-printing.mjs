// Video 7: printing logs (guide 4.2, 4.4)
import { oilLease } from './_common.mjs';
export default {
  title: 'Printing logs',
  subtitle: 'Choose the columns and layout, check the page, then make the PDF',
  recap: ['Column presets set what the log shows', 'PDF preview is exactly what prints', 'Reports prints every log, or a whole appendix'],
  async setup({ js }) { await js(`${oilLease} goTab('log'); await w(400);`); },
  async run({ caption, settle, click, wait, focus }) {
    await caption('The **Full log** is your printed log, drawn from what you entered.');
    await settle(600);
    await caption('The panel beside it picks the columns: **Essential**, **Standard**, or everything with data.');
    await focus('text=Essential', 260);
    await click('text=Essential', { pause: 1600 });
    await click('text=Standard', { pause: 1600 });
    await settle();
    await focus(null);
    await caption('Each graph, SPT, VOC and lab results, has its own style there too.');
    await click('text=PDF preview', { pause: 2000 });
    await settle();
    await caption('**PDF preview** shows the page exactly as it prints, title block and page breaks included.');
    await settle(800);
    await caption('Text size, column widths and sample symbols are set here.');
    await click('text=Small', { pause: 1400 });
    await click('text=Normal', { pause: 1400 });
    await settle();
    await caption('**Download PDF** makes this log. The **Reports** menu prints every log, or a full report appendix.');
    await click('text=Reports in #menubar', { pause: 1800 });
    await settle(600);
    await click('text=Reports in #menubar', { pause: 600 });
  },
};
