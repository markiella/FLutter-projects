const { MAINLAND, ISLANDS, islandFor, islandAt, islandForTown, distancesToCenters } = require('../constants/islands');

// Real pins from the database (GeoJSON [lng, lat]).
const PINS = {
  navalPort: [124.391643, 11.560345],
  busVanTerminalNaval: [124.39148, 11.560735],
  kawayanPort: [124.359178, 11.681867],
  maripipiPort: [124.349695, 11.777354],
  maripipiPort2: [124.30197, 11.774055],
  higatanganMabini: [124.27454024315719, 11.565208949188584],
  higatanganLibertad: [124.27249483988787, 11.57081358319007],
  higatanganIsland: [124.2756191, 11.5638247],
  sambawanIsland: [124.2643267, 11.7665869],
  agtaBeachResort: [124.3615437, 11.63892188],
  isabelleIslandResort: [124.4516917, 11.490724],
};

describe('islands', () => {
  test('the four islands', () => {
    expect(ISLANDS).toEqual([MAINLAND, 'Sambawan', 'Higatangan', 'Maripipi']);
  });

  test.each([
    ['navalPort', MAINLAND],
    ['busVanTerminalNaval', MAINLAND],
    ['kawayanPort', MAINLAND],
    ['agtaBeachResort', MAINLAND],
    ['isabelleIslandResort', MAINLAND],
    ['maripipiPort', 'Maripipi'],
    ['maripipiPort2', 'Maripipi'],
    ['higatanganMabini', 'Higatangan'],
    ['higatanganLibertad', 'Higatangan'],
    ['higatanganIsland', 'Higatangan'],
    ['sambawanIsland', 'Sambawan'],
  ])('%s is on %s', (pin, island) => {
    expect(islandAt(PINS[pin])).toBe(island);
  });

  test('a town name means the town proper: Naval is the mainland although Higatangan belongs to Naval', () => {
    expect(islandForTown('Naval')).toBe(MAINLAND);
    expect(islandForTown('  naval ')).toBe(MAINLAND);
    expect(islandForTown('Maripipi')).toBe('Maripipi');
    expect(islandForTown('Kawayan')).toBe(MAINLAND);
    expect(islandForTown('Higatangan')).toBeNull(); // not a town
    expect(islandForTown('Tacloban')).toBeNull();
  });

  test('coordinates win over the town; without coordinates the town proper decides', () => {
    expect(islandFor(PINS.higatanganIsland, 'Naval').island).toBe('Higatangan');
    expect(islandFor(PINS.sambawanIsland, 'Maripipi').island).toBe('Sambawan');
    expect(islandFor(null, 'Naval').island).toBe(MAINLAND);
    expect(islandFor(null, 'Maripipi').island).toBe('Maripipi');
    expect(islandFor(null, 'Nowhere').island).toBeNull();
    expect(islandFor([NaN, 11.5], 'Naval').island).toBe(MAINLAND);
  });

  test('distances are measured from each island centre', () => {
    const d = distancesToCenters(PINS.maripipiPort2);
    expect(d.Maripipi).toBeGreaterThan(3.5);
    expect(d.Maripipi).toBeLessThan(4.1);
    expect(d.Sambawan).toBeGreaterThan(4); // Port 2 is on Maripipi, not on the Sambawan islets
  });
});
