/** Schematic surface-current paths copied from Hive Academy Earth Atlas
 *  `science/earth/layers/ocean/currents.mjs` (Ocean Dynamics Atlas waypoints).
 *  Teaching drawing only — not measured velocities. */
export const CURRENTS = [
  { id: 'gulf', name: 'Gulf Stream', kind: 'warm', pts: [[23, -84], [26, -80], [31, -79], [36, -75], [40, -69], [43, -60], [46, -48]] },
  { id: 'drift', name: 'North Atlantic Drift', kind: 'warm', pts: [[46, -48], [49, -37], [53, -26], [57, -16], [62, -7], [68, 2]] },
  { id: 'labrador', name: 'Labrador Current', kind: 'cold', pts: [[64, -62], [58, -58], [52, -54], [46, -51], [42, -53]] },
  { id: 'canary', name: 'Canary Current', kind: 'cold', pts: [[44, -13], [38, -13], [31, -16], [24, -18], [17, -22]] },
  { id: 'brazil', name: 'Brazil Current', kind: 'warm', pts: [[-7, -34], [-14, -37], [-22, -41], [-30, -48], [-37, -54]] },
  { id: 'benguela', name: 'Benguela Current', kind: 'cold', pts: [[-36, 17], [-30, 14], [-23, 11], [-15, 7], [-9, 2]] },
  { id: 'agulhas', name: 'Agulhas Current', kind: 'warm', pts: [[-15, 41], [-22, 37], [-29, 32], [-34, 26], [-38, 20]] },
  { id: 'acc', name: 'Antarctic Circumpolar Current', kind: 'cold', closed: true, pts: [[-56, 0], [-59, 30], [-57, 60], [-60, 90], [-57, 120], [-61, 150], [-59, 180], [-61, -150], [-58, -120], [-57, -90], [-59, -60], [-56, -30]] },
  { id: 'humboldt', name: 'Humboldt Current', kind: 'cold', pts: [[-44, -76], [-36, -74], [-28, -72], [-18, -73], [-9, -80], [-3, -84]] },
  { id: 'equatorial', name: 'North Equatorial Current', kind: 'warm', pts: [[10, -110], [11, -135], [11, -160], [11, -185], [11, -210], [12, -230], [13, -238]] },
  { id: 'kuroshio', name: 'Kuroshio Current', kind: 'warm', pts: [[14, 125], [20, 124], [26, 128], [31, 133], [35, 139], [37, 145], [38, 152]] },
  { id: 'california', name: 'California Current', kind: 'cold', pts: [[50, -130], [44, -128], [38, -125], [32, -120], [26, -114]] },
  { id: 'eac', name: 'East Australian Current', kind: 'warm', pts: [[-16, 150], [-22, 154], [-28, 154], [-34, 152], [-40, 150]] },
];

export const PLATE_COLORS = {
  SUB: '#ff5a4f',
  OCB: '#ff9a4a',
  CCB: '#ffc861',
  OSR: '#4fe0c2',
  CRB: '#7fe36b',
  OTF: '#b48cff',
  CTF: '#e58cff',
};
