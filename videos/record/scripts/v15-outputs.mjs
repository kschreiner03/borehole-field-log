// Video 15: outputs, the report pages (guide 10.3)
import { oilLease } from './_common.mjs';
export default {
  title: 'Outputs for the report',
  subtitle: 'Report pages that fill themselves from the data, figures you can edit, and one PDF at the end',
  recap: ['Data pages stay up to date by themselves', 'Figures keep their own settings and labels', 'Create PDF makes the whole appendix in one file'],
  async setup({ js }) { await js(`${oilLease} goTab('compose'); await w(1500);`); },
  async run({ caption, settle, click, choose, type, note, focus }) {
    await caption('**Outputs** is your report appendix: every page for the client, in order, in your title block.');
    await focus('.cmp-pg[data-cpage="0"]', 10);
    await settle(400);
    await focus(null);
    note('Pages that fill themselves', 'The key to symbols, the logs, the test summary and the groundwater table are built from the project, and update when the data changes.', 'Figures, such as the plan and the section, keep their own settings.');
    await caption('Pages like the key, the logs and the test summary fill themselves, and stay current as you log.');
    await click('.cmp-pg[data-cpage="4"]', { pause: 1500 });
    await settle(600);
    note(null);

    await caption('Figures are editable: the **location plan** has its own map, legend, north arrow and scale.');
    await click('.cmp-pg[data-cpage="1"]', { pause: 1800 });
    await settle(700);
    await caption('The **cross-section** page keeps its own date, method and style, labels included.');
    await click('.cmp-pg[data-cpage="2"]', { pause: 1800 });
    await settle(700);
    await caption('Rename any page in your own words.');
    await click('text=Edit page', { pause: 600 });
    await focus('#cmp-title', 60);
    await click('#cmp-title', { selectAll: true });
    await type('FIGURE 3 - CROSS-SECTION A-A (BENZENE)');
    await settle(600);
    await focus(null);

    await caption('Add more: another section, **photographs**, the analytical table, or a page from a PDF.');
    await choose('#cmp-add-page', 'photos', { pause: 1800 });
    await settle(500);
    await caption('**All pages** shows the whole set, ready to reorder.');
    await click('text=All pages', { pause: 2200 });
    await settle(800);

    await caption('**Templates** start from a set you already use: geotechnical, Phase Two, logs only, or the model report.');
    await focus('#cmp-tpl', 60);
    await choose('#cmp-tpl', 'p:env', { pause: 1200 });
    await settle(400);
    await focus(null);
    await caption('**Create PDF** makes the whole appendix in one file. Excel, AGS 4 and GIS exports sit beside it.');
    await focus('[data-act="cmp-pdf"]', 120);
    await settle(900);
    await focus(null);
  },
};
