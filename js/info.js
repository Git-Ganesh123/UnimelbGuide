// Short notes on landmark buildings, shown when you tap the place card. Kept brief and
// factual; library hours change through the year, so they link to the library's own page
// instead of copying times that would go out of date.
const LIB = 'https://library.unimelb.edu.au/library-locations-and-opening-hours';

export const INFO = [
  { re: /^Old Quad/i, title: 'Old Quadrangle', about: 'The university\'s first building, begun in the 1850s soon after the university was founded in 1853. The sandstone quad now hosts exhibitions, events and the Treasury collection spaces.' },
  { re: /^Old Arts/i, title: 'Old Arts', about: 'Gothic Revival building from the 1920s, known for its clock tower over the South Lawn. Home to the Faculty of Arts and lecture theatres used by thousands of students each week.' },
  { re: /^Wilson Hall/i, title: 'Wilson Hall', about: 'The university\'s great hall, used for graduations and exams. The original Gothic hall burned down in 1952; today\'s modernist hall opened in 1956.' },
  { re: /^Baillieu Library/i, title: 'Baillieu Library', about: 'The main library for arts, humanities and social sciences, opened in 1959. It also holds the university\'s Special Collections of rare books, prints and maps.', hours: LIB },
  { re: /Eastern Resource Centre|^ERC\b/i, title: 'Eastern Resource Centre (ERC)', about: 'Library and study hub on the east side of campus, with group study rooms, computers and food outlets on the ground floor.', hours: LIB },
  { re: /Giblin Eunson|Business and Economics|^FBE\b/i, title: 'Giblin Eunson Library', about: 'The business and economics library inside the FBE Building at 111 Barry Street.', hours: LIB },
  { re: /^Law\b|Melbourne Law School/i, title: 'Melbourne Law School', about: 'The Law Building at 185 Pelham Street, with the Law Library and moot courts. It looks out over University Square.', hours: LIB },
  { re: /Glyn Davis|Melbourne School of Design|^MSD\b/i, title: 'Glyn Davis Building (MSD)', about: 'Home of the Faculty of Architecture, Building and Planning, opened in 2014. The timber-lined atrium with its hanging studio is a well-known study spot, and the ABP Library is inside.', hours: LIB },
  { re: /^Union House/i, title: 'Union House', about: 'The heart of student life: the student union (UMSU), clubs, food court, Union Theatre and events on the lawn outside.' },
  { re: /^Arts West/i, title: 'Arts West', about: 'Arts teaching building opened in 2016. Its facade is printed with images of objects from the university\'s cultural collections.' },
  { re: /Melbourne Connect/i, title: 'Melbourne Connect', about: 'Innovation precinct on Swanston Street, on the former Royal Women\'s Hospital site. Home of the School of Computing and Information Systems and the Science Gallery.' },
  { re: /Ian Potter Museum|Potter Museum/i, title: 'The Ian Potter Museum of Art', about: 'The university\'s art museum on Swanston Street, showing contemporary and historical art from its collection. Entry is free.' },
  { re: /^Grainger Museum/i, title: 'Grainger Museum', about: 'Built in 1938 by the composer Percy Grainger to hold his own collection, it is one of Australia\'s first purpose-built museums of music.' },
  { re: /^Old Geology/i, title: 'Old Geology', about: 'Heritage-listed Victorian building from the 1880s, one of the oldest teaching buildings still in use on campus.' },
  { re: /^John Medley/i, title: 'John Medley Building', about: 'Two tan brick towers joined by a bridge over the main walk from Gate 10. The "Welcome / Wominjeka" banner on the bridge greets you as you enter from Grattan Street; Wominjeka means welcome in Woiwurrung, the language of the Wurundjeri people.' },
  { re: /Gatekeeper/i, title: 'Gatekeeper\'s Lodge', about: 'Historic gatekeeper\'s cottage beside Gate 10 on Grattan Street. The 1876 Gothic gates that once stood here were taken down in 1957; Gate 10 is now the main walk into campus.' },
  { re: /Sidney Myer Asia Centre/i, title: 'Sidney Myer Asia Centre', about: 'Home of the Asia Institute and the Carrillo Gantner Theatre, a venue for talks, films and performances.' },
  { re: /^Beaurepaire/i, title: 'Beaurepaire Centre', about: 'The university\'s sports centre, with a pool, gym and courts next to the athletics track and University Oval.' },
  { re: /^Alan Gilbert/i, title: 'Alan Gilbert Building', about: 'Teaching and research building on Grattan Street, home of the Melbourne School of Health Sciences.' },
  { re: /^Lincoln Square$/i, title: 'Lincoln Square', about: 'A 1.5 hectare park between Swanston, Bouverie, Pelham and Grattan Streets, with lawns, big trees and a playground. A popular shortcut and lunch spot for students.' },
];

export function infoFor(name) {
  if (!name) return null;
  return INFO.find((i) => i.re.test(name)) || null;
}
