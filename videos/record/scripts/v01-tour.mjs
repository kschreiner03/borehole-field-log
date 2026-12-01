// Video 1: a tour of the app (guide 1.3)
export default {
  title: 'A tour of the app',
  subtitle: 'The menus, the toolbar, the pages on the left and Find anything',
  recap: ['Every page is one click from the rail on the left', 'Find anything (Ctrl+K) reaches any command or borehole', 'The status bar tells you your work is saved'],
  async setup({ wait }) { await wait(300); },
  async run({ caption, settle, click, type, key, wait, focus }) {
    await caption('Start with the example project: **Tools**, then **Load example**.');
    await click('text=Tools in #menubar', { pause: 600 });
    await click('text=Load example: oil lease delineation', { pause: 1500 });
    await caption('It\'s a fictional oil lease delineation: ten boreholes and seven wells to explore.');
    await settle(400);

    await focus('#menubar', 20);
    await caption('Across the top, the **menu bar** holds every command.');
    await settle();
    await focus('.titlebar', 10);
    await caption('Below it, the **toolbar** keeps the ones you use most: new borehole, save, undo, the log and PDF.');
    await settle();
    await focus(null);

    await caption('The **rail** on the left holds the pages. **Overview** sums up the project.');
    await click('#prail [data-tab="home"]', { pause: 1600 });
    await settle();
    await caption('**Map** puts every borehole on the site.');
    await click('#prail [data-tab="site"]', { pause: 2000 });
    await settle();
    await caption('**Tables** lists every layer and sample, ready to edit or paste from Excel.');
    await click('#prail [data-tab="table"]', { pause: 1600 });
    await settle();
    await caption('**Water** holds the groundwater readings and the flow direction.');
    await click('#prail [data-tab="gw"]', { pause: 1600 });
    await settle();

    await caption('**Borehole** is where you log: four tabs of data, with the log drawing beside them.');
    await click('#prail [data-tab="edit"]', { pause: 1400 });
    await click('.dtabs [data-dtab="soil"]', { pause: 800 });
    await click('.dtabs [data-dtab="samples"]', { pause: 800 });
    await click('.dtabs [data-dtab="ww"]', { pause: 800 });
    await settle();
    await caption('**Full log** shows it full size, and **PDF preview** shows the printed page.');
    await click('text=Full log', { pause: 1800 });
    await click('text=PDF preview', { pause: 2200 });
    await settle();

    await caption('Can\'t find something? **Find anything**, or Control K, searches every command and borehole.');
    await click('[data-act="find"]', { pause: 600 });
    await type('water');
    await focus('#find', 20);
    await settle(600);
    await key('Escape');
    await focus(null);
    await focus('#statusbar', 10);
    await caption('The **status bar** confirms your work is saved, and which project you\'re in.');
    await settle();
    await focus(null);
  },
};
