// What is never told to her: schools, nurseries, clinics and hospitals (children, health), in English by the words, in about thirty languages by their commonest words, and by the English
// description Wikidata gives the same thing. Pure. Not a route (the file starts with "_"); api/knowledge.js (what she is told) and api/_wiki.js (where she can smell there is something to learn) both use it,
// so that she never smells a food she will not be given.
// A best effort: a language that is not listed here is not filtered by its own words, and nobody has audited the lists.
const OFF_LIMITS = /\b(school|academy|nursery|pre-?school|kindergarten|sixth form|hospital|clinic|surgery|medical cent(?:re|er)|health cent(?:re|er))\b/i;
const MUSEUMISH = /\b(museum|gallery|heritage)\b/i;
const SPACED = ['école', 'ecole', 'collège', 'lycée', 'crèche', 'hôpital', 'clinique', 'schule', 'krankenhaus', 'klinik', 'kindergarten', 'escuela', 'colegio', 'guardería', 'clínica', 'hospital', 'scuola', 'ospedale', 'asilo nido',
  'escola', 'creche', 'школа', 'гимназия', 'лицей', 'больница', 'поликлиника', 'детский сад', 'школа', 'مدرسة', 'مستشفى', 'عيادة', 'روضة', 'okul', 'hastane', 'anaokulu', 'szkoła', 'szpital', 'przychodnia',
  'škola', 'nemocnice', 'skola', 'sjukhus', 'sykehus', 'skole', 'sairaala', 'koulu', 'σχολείο', 'νοσοκομείο', 'בית ספר', 'בית חולים', 'स्कूल', 'अस्पताल', 'โรงเรียน', 'โรงพยาบาล', 'trường', 'bệnh viện', 'sekolah', 'rumah sakit', 'shule', 'hospitali'];
const UNSPACED = ['学校', '學校', '小学', '中学', '小學', '中學', '幼儿园', '幼稚园', '幼稚園', '托儿所', '医院', '醫院', '诊所', '診所', '保育園', '病院', 'クリニック', '診療所', '학교', '병원', '유치원', '어린이집'];
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OFF_LIMITS_ML = new RegExp(`(?<![\\p{L}])(?:${SPACED.map(esc).join('|')})(?![\\p{L}])|${UNSPACED.map(esc).join('|')}`, 'iu');
const MUSEUMISH_ML = new RegExp(`(?<![\\p{L}])(?:musée|museo|museu|muzeum|múzeum|müze|музей|متحف|museum|gallery|galerie|galleria)(?![\\p{L}])|博物馆|博物館|美術館|美术馆|ミュージアム|박물관|미술관`, 'iu');
// title, the article's own short description, and (when it is known) the English description Wikidata gives the same thing
function offLimits(title, description, english = '') {
  const t = `${title} ${description || ''}`, en = `${english || ''}`;
  if (OFF_LIMITS.test(t) && !MUSEUMISH.test(t)) return true;
  if (en && OFF_LIMITS.test(en) && !MUSEUMISH.test(en)) return true;
  return OFF_LIMITS_ML.test(t) && !MUSEUMISH_ML.test(t);
}


module.exports = { offLimits, OFF_LIMITS, OFF_LIMITS_ML };
