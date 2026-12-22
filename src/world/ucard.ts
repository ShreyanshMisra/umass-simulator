/** Where you lived. `site` is a building name, or a landmark id where the hall has no footprint of its own. */
export interface Dorm { id: string; name: string; site: string }

const hall = (name: string, site = `${name} Hall`): Dorm => ({ id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, site });

export const DORMS: readonly { area: string; halls: readonly Dorm[] }[] = [
  { area: 'Southwest', halls: [
    ...['Cance', 'Coolidge', 'Crampton', 'Emerson', 'James', 'John Adams', 'John Quincy Adams', 'Kennedy', 'MacKimmie',
      'Melville', 'Moore', 'Patterson', 'Pierpont', 'Prince', 'Thoreau', 'Washington'].map(name => hall(name)),
  ] },
  { area: 'Central', halls: ['Baker', 'Brett', 'Brooks', 'Butterfield', 'Chadbourne', 'Gorman', 'Greenough', 'Van Meter', 'Wheeler'].map(name => hall(name)) },
  { area: 'Orchard Hill', halls: ['Dickinson', 'Field', 'Grayson', 'Webster'].map(name => hall(name, 'orchard-hill-quad')) },
  { area: 'Northeast', halls: ['Crabtree', 'Dwight', 'Hamlin', 'Johnson', 'Knowlton', 'Leach', 'Lewis', 'Mary Lyon', 'Thatcher'].map(name => hall(name)) },
  { area: 'Sylvan', halls: ['Brown', 'Cashin', 'McNamara'].map(name => hall(name)) },
  { area: 'North', halls: ['North A', 'North B', 'North C', 'North D'].map(name => hall(name, name)) },
  { area: 'Honors College', halls: ['Birch', 'Elm', 'Linden', 'Maple', 'Oak', 'Sycamore'].map(name => hall(name, 'commonwealth-honors-college')) },
];
export const findDorm = (id: string | undefined) => DORMS.flatMap(({ halls }) => halls).find(dorm => dorm.id === id);

const KEY = 'umass-ucard';
export const FIRST_CLASS = 1950;
export const lastClass = (now = new Date()) => now.getFullYear() + 5;

/** Class year and dorm, kept on this device only. */
export function createUCard() {
  let year: number | undefined, dorm: Dorm | undefined, startHere = false;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (Number.isInteger(saved?.year) && saved.year >= FIRST_CLASS && saved.year <= lastClass()) year = saved.year;
    dorm = findDorm(saved?.dorm);
    startHere = Boolean(dorm) && saved?.startHere === true;
  } catch { /* No card yet. */ }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ year, dorm: dorm?.id, startHere })); } catch { /* Kept for this visit. */ }
  }
  return {
    get year() { return year; },
    get dorm() { return dorm; },
    /** Begin each visit at your dorm instead of where you left off. */
    get startHere() { return startHere; },
    /** "Class of 2008 · Pierpont", or as much of it as you filled in. */
    get line() { return [year && `Class of ${year}`, dorm?.name].filter(Boolean).join(' · '); },
    setYear(next: number | undefined) { year = next; save(); },
    setDorm(id: string) {
      const first = !dorm;
      dorm = findDorm(id);
      startHere = Boolean(dorm) && (first || startHere);
      save();
    },
    setStartHere(next: boolean) { startHere = next && Boolean(dorm); save(); },
  };
}
export type UCard = ReturnType<typeof createUCard>;
