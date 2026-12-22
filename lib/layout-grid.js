/** Desktop grid areas that give freed space to the Earth panel. */
export function desktopGridStyle(minimized = {}) {
  const left = minimized.status ? 'earth' : 'status';
  const rightTop = minimized.time ? 'earth' : 'time';
  const rightBot = minimized.swx ? 'earth' : 'swx';
  const landLeft = minimized.spec2d && minimized.landscape ? 'earth' : 'land';
  const landRight = minimized.context ? (landLeft === 'earth' ? 'earth' : landLeft) : 'ctx';
  const bottomLeft = minimized.timeline
    ? (minimized.flares ? (landLeft === 'earth' ? 'earth' : landLeft) : 'flares')
    : 'tl';
  const bottomMid = minimized.flares
    ? (minimized.timeline ? bottomLeft : 'tl')
    : 'flares';
  const bottomRight = minimized.context ? bottomMid : 'ctx';

  const areas = [
    `${left} earth earth ${rightTop}`,
    `${left} earth earth ${rightBot}`,
    `${landLeft} ${landLeft} ${landLeft} ${landRight}`,
    `${bottomLeft} ${bottomLeft} ${bottomMid} ${bottomRight}`,
  ];

  const row3 = (minimized.spec2d && minimized.landscape && minimized.context) ? 'minmax(0, 8fr)' : 'minmax(0, 38fr)';
  const row4 = (minimized.timeline && minimized.flares && minimized.context) ? 'minmax(0, 8fr)' : 'minmax(0, 15fr)';

  return {
    gridTemplateColumns: '24fr 28fr 19fr 29fr',
    gridTemplateRows: `minmax(0, 28fr) minmax(0, 19fr) ${row3} ${row4}`,
    gridTemplateAreas: areas.map((row) => `'${row}'`).join(' '),
  };
}
