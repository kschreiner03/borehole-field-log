// Video 14: the groundwater model (guide 10.2; the Model tutorial). MODFLOW 6 runs for real; long runs are cut short.
export default {
  title: 'The groundwater model',
  subtitle: 'MODFLOW 6 from your logs: set it up, calibrate it, test it, and see the plume it predicts',
  recap: ['The model is built from your logs, slug tests and water levels', 'Read the fit before you trust the result', 'Change one input and run again to see what it controls'],
  mf6: true,
  async setup({ js }) { await js(`loadXsExample(); await w(600); goTab('gwm'); await w(1200);`); },
  async run({ caption, settle, click, type, note, focus, skip, until, drag, wait, js }) {
    note('A model from your logs', 'Layers come from the logs, conductivity from slug tests, and the water levels from your monitoring rounds. It runs the USGS MODFLOW 6 on this computer.', 'Results are labelled “Model, not measured” wherever they are drawn.');
    await caption('The **Model** page builds a groundwater model straight from your project, and runs **MODFLOW 6** right here.');
    await settle(600);
    note(null);
    await focus('#gwm-setup', 20);
    await caption('Set-up: the round to fit, the cell size, and a starting recharge from CCME guidance.');
    await settle();
    await focus('#gwm-units', 20);
    await caption('One layer per soil unit. Each conductivity says where it came from: a slug test, your value, or calibration.');
    await settle();
    await focus(null);

    await caption('**Run model** gives a first answer in a second or two.');
    await click('[data-act="gw-run"]', { pause: 300 });
    await until('!S.gwm?.busy');
    await settle(300);

    await caption('**Calibrate** tunes the unknowns until the model matches your measured water levels.');
    await click('[data-act="gw-cal"]', { pause: 1200 });
    await skip(() => until('!S.gwm?.busy'), 'Calibration ran: 45 s');
    await focus('#gwm-cal-sec', 10);
    note('Judging the fit', 'RMSE: how far the model is from the measured heads. Mean error: biased high or low. Mass balance: should be close to zero.', 'Red correlations and the warnings say which values the heads cannot pin down.');
    await caption('Read the fit before you trust it: the error, any bias, and what the water levels can\'t pin down.');
    await settle(1200);
    note(null);
    await focus(null);

    await caption('Now test it. What if only half as much rain soaked in? Halve the **recharge** and run again.');
    await focus('#gwm-setup', 20);
    await click('#gwm-rch', { selectAll: true });
    await type('0.0004');
    await click('[data-act="gw-run"]', { pause: 300 });
    await until('!S.gwm?.busy');
    if (await js(`return /convergence failure|terminat/i.test(document.querySelector('#view').textContent)`)) throw new Error('the what-if run did not converge');
    await focus(null);
    await caption('On the section, the model\'s water table, the dotted purple line, drops.');
    await click('#prail [data-tab="xsec"]', { pause: 1800 });
    await focus('#xs-draw', 0);
    await settle(1500);
    await focus(null);
    await caption('Clear the value to return to the calibrated recharge.');
    await click('#prail [data-tab="gwm"]', { pause: 1400 });
    await click('#gwm-rch', { selectAll: true });
    await type(' ');
    await click('[data-act="gw-run"]', { pause: 300 });
    await until('!S.gwm?.busy');
    await settle(300);

    await caption('**Run transport** carries the benzene with the flow, from the source well and release date.');
    await click('[data-act="gw-trans"]', { pause: 1200 });
    await skip(() => until('!S.gwm?.busy'), 'Transport ran: 51 s');
    await settle(600);
    await caption('The section now shows the model plume, still bent to match every measured result.');
    await click('#prail [data-tab="xsec"]', { pause: 2000 });
    await focus('#xs-draw', 0);
    await settle(1200);
    await focus(null);
    await caption('In **3D**, turn the site to see wells, soil, water table and plume together.');
    await click('#prail [data-tab="v3d"]', { pause: 3000 });
    await drag('#v3d', 260, 40, 2200);
    await settle(800);
    await caption('One click adds the model pages to your report; another exports the files for a reviewer.');
    await click('#prail [data-tab="gwm"]', { pause: 1500 });
    await focus('[data-act="gw-report"]', 120);
    await settle(1000);
    await focus(null);
  },
};
