// Video 3: logging soil fast (script in docs/guide.md, section 15)
export default {
  title: 'Logging soil fast',
  subtitle: 'Type the whole layer, check the Reads as line, press Enter',
  recap: ['Type a layer in one line: depths, soil, then the words', 'The Reads as line shows how it was understood', 'The step buttons build the same description by tapping'],
  async setup({ js, wait }) {
    await js(`loadLloydExample(); await w(400); S.sel = sortedList().find(b => b.name === 'BH24-01').id; goTab('edit'); await w(300);`);
    await wait(500);
  },
  async run({ caption, settle, click, type, key, wait, focus, probe, js }) {
    await caption('Start with a new borehole in the example project.');
    await click('[data-act="new"]', { pause: 900 });
    await caption('Open **Soil & observations**.');
    await click('.dtabs [data-dtab="soil"]', { pause: 900 });

    await caption('Type the whole layer in one line: the depths, then the soil code.');
    await focus('.lt-box', 30);
    await click('#lt-type', { selectAll: true });
    await type('0-0.3 TOP');
    await caption('**Reads as** shows how the app understood it. Press **Enter**.');
    await wait(1400);
    await key('Enter');
    await focus(null);
    await caption('The layer joins the table, and the log draws it at once.');
    await wait(1800);

    await caption('Next layer. Describe it the way you\'d say it: the words can come in any order.');
    await click('text=Add layer', { pause: 700 });
    await focus('.lt-box', 30);
    await click('#lt-type', { selectAll: true });
    await type('0.3-1.2 CL silty, trace sand, firm, moist, brown');
    await wait(1500);
    await key('Enter');
    await focus(null);
    await caption('Each word lands in its step: soil, modifiers, consistency, moisture and colour.');
    await wait(2600);

    await caption('**CSSC** codes work too, with field codes like **St** for stiff.');
    await click('text=Add layer', { pause: 700 });
    await focus('.lt-box', 30);
    await click('#lt-type', { selectAll: true });
    await type('1.2-2.0 SiCL, St, moist, dark grey');
    await wait(1500);
    await key('Enter');
    await focus(null);
    await wait(2200);

    await caption('Prefer tapping? Build a layer with the **step buttons**, soil first.');
    await click('text=Add layer', { pause: 700 });
    await focus('#ldetail [data-step="uscs"]', 24);
    await click('#ldetail [data-step="uscs"] select', { pause: 300 });
    await js(`const s = document.querySelector('#ldetail [data-step="uscs"] select'); s.value = 'SP'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));`);
    await wait(900); await probe('soil chosen');
    await caption('Then tap a word for each step: compactness, moisture, colour.');
    await click('text=Compact in #ldetail', { pause: 700 });
    await click('#ldetail [data-lstep="moisture"]', { pause: 500 });
    await click('text=Wet in #ldetail', { pause: 700 });
    await click('text=brown in #ldetail', { pause: 900 });
    await caption('Type just the depths and the description stays as it is.');
    await click('#lt-type', { selectAll: true });
    await type('2.0-3.5');
    await wait(1200);
    await key('Enter');
    await focus(null);
    await wait(1800);

    await caption('**Same as layer above** copies the description into a new layer.');
    await click('text=Add layer', { pause: 700 });
    await click('text=Same as layer above', { pause: 1200 });
    await click('#lt-type', { selectAll: true });
    await type('3.5-4.2 SP poorly graded, compact, wet, grey');
    await key('Enter');
    await caption('**Part of the unit above** logs it as a change within that unit, with a dashed boundary.');
    await click('text=Soil science names, unit and log note in #ldetail', { pause: 600 });
    await click('text=Part of the unit above in #ldetail', { dx: .012, pause: 1600 });
    await caption('The **⋯ menu** inserts, splits, moves or deletes a layer.');
    await click('#ldetail .lmenu summary', { pause: 1800 });
    await click('#ldetail .lmenu summary', { pause: 500 });

    await caption('On the **Full log**, click any description to edit it in place.');
    await click('text=Full log', { pause: 1500 });
    await click('[data-ed="layer"][data-desc][data-i="1"]', { pause: 800 });
    await focus('#lt-inline', 40);
    await click('#lt-inline', { selectAll: true });
    await type('CL silty, some sand, stiff, moist, brown');
    await key('Enter');
    await focus(null);
    await caption('That\'s the whole method: type it, check **Reads as**, press **Enter**.');
    await wait(2500);
  },
};
