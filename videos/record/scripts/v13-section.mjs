// Video 13: cross-sections and how the plume is interpolated between boreholes (guide 10.1; the Section tutorial)
export default {
  title: 'Cross-sections and plumes',
  subtitle: 'Draw the section, then see how each interpolation method fills the gaps between boreholes',
  recap: ['Measured is solid; interpreted is dashed, shaded or labelled', 'Each method fills the gaps differently: pick the one you can defend', 'Automatic tests them all against your own samples'],
  async setup({ wait }) { await wait(300); },
  async run({ caption, settle, click, choose, note, wait, focus }) {
    await caption('Load the cross-section example: a fictional service station with a **benzene** plume.');
    await click('text=Tools in #menubar', { pause: 600 });
    await click('text=Load example: cross-section and plume', { pause: 1800 });
    await click('#prail [data-tab="xsec"]', { pause: 1800 });
    await settle();

    await focus('#xs-draw', 10);
    await caption('The section shows each log as a column, the soil units joined between them, and the water table.');
    await settle();
    await caption('The rule: **measured** is solid. **Interpreted** is dashed, shaded or labelled.');
    await settle(400);
    await focus(null);

    await caption('Pick boreholes here to set the line. Until you pick two, it\'s a best fit through all of them.');
    await focus('.sec-chips', 30);
    await settle(400);
    await focus(null);

    await caption('Now the plume: benzene in **groundwater**, from this round only.');
    await choose('#xs-medium', 'groundwater', { pause: 1600 });
    await settle();

    // each method: choose it, explain it beside the drawing
    const method = async (value, title, body, foot, say) => {
      await choose('#xs-shape', value, { pause: 600 });
      note(title, body, foot);
      await focus('#xs-draw', 0);
      await caption(say);
      await settle(1200);
    };
    await method('guided', 'Model-guided', 'The shape comes from the groundwater model, then is corrected to equal every measured result at its well screen.', 'MODFLOW 6 when run, else Domenico (1987). Labelled “interpreted”.',
      '**Model-guided** borrows its shape from the groundwater model, then bends it to match every result.');
    await method('data', 'Data only', 'Results are blended between neighbouring wells, only across the depths the screens cover. Nothing is drawn above or below.', 'The most cautious picture: no model, no extrapolation.',
      '**Data only** blends between wells across the screens, and draws nothing where nothing was sampled.');
    await method('krige', 'Ordinary kriging, 3D', 'Each point is a weighted average of nearby results. The weights come from how alike samples are at each distance, read from the data itself.', 'Matheron (1963). As ArcGIS Kriging (ordinary) and SAGA in QGIS.',
      '**Kriging** learns from your data how fast results change with distance, and weighs each well by it. Smooth, and it reports its own error.');
    await method('idw', 'Inverse distance, 3D', 'Each point averages the nearest samples, with closer ones counting more. Simple and local.', 'Shepard (1968). As QGIS IDW: 12 nearest, power 2.',
      '**Inverse distance** lets nearer wells count more. It\'s local, so it can look spotty around each well.');
    await method('nn', 'Natural neighbour', 'Uses only the samples around each point, weighted by how much area each one would give up. Smooth, and never beyond the samples.', 'Sibson (1981). As ArcGIS Natural Neighbor.',
      '**Natural neighbour** uses only the surrounding samples, so it never invents values past the last well.');
    await method('ik', 'Indicator kriging', 'Each sample becomes over or under the guideline. The contours are the 50, 80 and 95 per cent chance of exceeding it, not concentrations.', 'Journel (1983). As ArcGIS indicator kriging.',
      '**Indicator kriging** maps the chance of exceeding the guideline: fifty, eighty and ninety-five per cent.');
    await method('auto', 'Automatic', 'Every method is fitted, each sample is left out and predicted from the others, and the method with the smallest typical error is used.', 'The note under the section says which won, and how the others did.',
      '**Automatic** tries every method, predicts each sample from the others, and keeps the most accurate.');
    note(null);
    await focus(null);
    await wait(700);

    await caption('The look is yours: shading, **contour lines**, or **filled bands** at one, ten and a hundred times the guideline.');
    await choose('#xs-style', 'lines', { pause: 1800 });
    await choose('#xs-style', 'bands', { pause: 1800 });
    await settle();

    await caption('Press **Play** to step through every round and watch the plume change.');
    await click('text=Play', { pause: 300 });
    await focus('#xs-draw', 0);
    await wait(6500);
    await focus(null);
    await caption('Every interpreted area keeps its label in the report.');
    await settle(600);
  },
};
