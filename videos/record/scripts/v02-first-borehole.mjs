// Video 2: your first borehole (guide 3.1, 3.2)
import { oilLease } from './_common.mjs';
export default {
  title: 'Your first borehole',
  subtitle: 'Add a borehole, fill in its details and place it with coordinates',
  recap: ['New borehole copies the project details for you', 'Coordinates place it on the map straight away', 'Everything saves as you type'],
  async setup({ js }) { await js(`${oilLease} goTab('edit'); await w(300);`); },
  async run({ caption, settle, click, type, key, wait, focus, js }) {
    await caption('**New borehole** adds the next one to the project, named in sequence.');
    await click('[data-act="new"]', { pause: 1200 });
    await settle();
    await caption('**Details & photos** is the log\'s header. The project details are already filled in.');
    await click('.dtabs [data-dtab="details"]', { pause: 900 });
    await focus('#f-name', 260);
    await settle();
    await caption('Add the driller, the rig and the hole size.');
    await click('#f-contractor', { selectAll: true });
    await type('Example Environmental Drilling Ltd.');
    await click('#f-rig', { selectAll: true });
    await type('Truck-mounted auger');
    await click('#f-diameter', { selectAll: true });
    await type('150');
    await caption('Then the date, and your initials as the logger.');
    await click('#f-date', { pause: 300 });
    await js(`const d = document.querySelector('#f-date'); d.value = '2026-11-30'; d.dispatchEvent(new Event('input', { bubbles: true }));`);
    await click('#f-logger', { selectAll: true });
    await type('E.F.');
    await settle();
    await focus(null);
    await caption('Place it with an **easting and northing**, or latitude and longitude, plus the ground elevation.');
    await focus('#f-easting', 140);
    await click('#f-easting', { selectAll: true });
    await type('560190');
    await click('#f-northing', { selectAll: true });
    await type('5894160');
    await click('#f-elevation', { selectAll: true });
    await type('652.30');
    await settle();
    await focus(null);
    await caption('There\'s no save step: the log header updates as you type.');
    await click('text=Full log', { pause: 2000 });
    await settle();
    await click('#prail [data-tab="site"]', { pause: 2200 });
    await caption('And there it is on the site plan, right where the coordinates put it.');
    await settle(500);
  },
};
