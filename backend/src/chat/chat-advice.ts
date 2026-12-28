/** Number words of two and up. "One", "isang" and "un" are left out: they are mostly articles. */
const ENGLISH_NUMBERS = 'two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty(?:-\\p{L}+)?|hundreds?|thousands?|dozen|half';
const OTHER_NUMBERS = [
  'dalawa(?:ng|mpu(?:ng|t)?)?|tatlo(?:ng|mpu(?:ng|t)?)?|apat|apatnapu(?:ng|t)?|lima(?:ng|mpu(?:ng|t)?)?|anim(?:napu(?:ng|t)?)?|pito(?:ng|mpu(?:ng|t)?)|walo(?:ng|mpu(?:ng|t)?)?|siyam(?:napu(?:ng|t)?)?|sampu(?:ng)?|labing-?\\p{L}+|(?:isang|dalawang|tatlong|apat na|limang|anim na|pitong|walong|siyam na) (?:daan|libo)(?:ng)?|sandaan(?:g)?|sanlibo(?:ng)?|kalahati(?:ng)?|duha|tulo|upat|unom|walo|napulo|kalim-?an|usa ka (?:gatos|libo)',
  'dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|veinti\\p{L}+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|cientos?|(?:dos|tres|cuatro|seis|ocho)cientos|quinientos|mil|mitad|dois|duas|quatro|sete|oito|dez|vinte|trinta|cinquenta|cem',
  'dua|tiga|empat|enam|tujuh|delapan|sembilan|sepuluh|belas|puluh|seratus|ratus|seribu|ribu|setengah|deux|trois|quatre|cinq|huit|neuf|dix|vingt|trente|quarante|cinquante|soixante|cent|mille|zwei|drei|vier|fünf|sechs|sieben|zehn|zwanzig|dreißig|vierzig|fünfzig|hundert|tausend',
].join('|');
const words = (list: string) => `(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`;
const DIGIT = '\\p{N}';
const EASTERN = '[一二三四五六七八九十百千万两兩]+(?:公斤|千克|キロ|斤|天|日|回|次|週|周|卡|歳|岁|kg)|(?:이|삼|사|오|육|칠|팔|구|십|백|천)+ ?(?:킬로|일|번|회)';
const NUMBER = `(?:${DIGIT}|${words(`${ENGLISH_NUMBERS}|${OTHER_NUMBERS}`)}|${EASTERN})`;
export const hasNumber = (text: string) => new RegExp(NUMBER, 'iu').test(text);

const VALUES: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, sixteen: 16, twenty: 20 };
/** English number words the server's own wording may hold, with the digits that stand for them. */
export const SERVER_NUMBERS = Object.keys(VALUES).join('|');
export const digitsFor = (word: string) => VALUES[word.toLowerCase()];

const near = (span: number) => `[^.!?\\n]{0,${span}}?`;
const claim = (source: string) => new RegExp(source, 'iu');
/** Statements about what this person did, ate, lifted or measures. Advice such as "you need 2 g" or "aim for 3 sets" is not one. */
const CLAIMS = [
  claim(`\\b(?:your|iyong|inyong|imong|tus?|sus?|votre|ton|ta|dein\\p{L}*|kamu|anda)\\b${near(70)}(?:(?<!\\p{L})(?:is|was|were|are|has|had|have|hit|reached|went|came|stands?|stood|sits?|shows?|showed|totals?|totall?ed|averages?|averaged|equals|ay|es|era|fue|son|está|estaba|tenía|tuvo|est|était|ist|war|adalah)(?!\\p{L})|[:=])${near(35)}${NUMBER}`),
  claim(`\\byou(?:'ve|'d)?(?: (?:have|had|also|only|just|already|recently|once|last|previously|actually|really|even|then|have only|have already))* (?!need|exceed|proceed|succeed|feed|speed|breed|bleed)(?:\\p{L}{2,}ed|ate|did|ran|had|drank|slept|got|hit|lost|made|went|were|burnt|lift|bench|squat|deadlift|press|weigh|average|been)\\b${near(50)}${NUMBER}`),
  claim(`\\byou(?:'re| are| were)(?: (?:at|on|about|around|only|now|currently|already|roughly|just|still|up to|down to))* (?:about |around )?${NUMBER}`),
  claim(`\\b(?:your|with your|at your) (?:\\p{L}+ )?${NUMBER}${near(25)}\\b(?:pr|record|best|max|bench|squat|deadlift|press|streak|bmi|weight|bodyweight)\\b`),
  claim(`\\b(?:best|record|pr|streak|timbang|bmi|level|max|heaviest|pinakamabigat)(?: na \\p{L}+)? (?:mo|nimo)\\b${near(40)}${NUMBER}`),
  claim(`\\b(?:mo|nimo|ka)\\b${near(30)}(?<!\\p{L})(?:ay|:)(?!\\p{L})${near(30)}${NUMBER}`),
  claim(`\\b(?:nag|naka|nakapag|na|naga|ni|mi)-?\\p{L}{2,} (?:ka|mo|nimo)\\b${near(40)}${NUMBER}`),
  claim(`\\b(?!existe\\b|consiste\\b|insiste\\b)\\p{L}+(?:aste|iste)\\b${near(40)}${NUMBER}`),
];
/** A number tied to a past day is a record in any wording: "Kumain ka ng 3,000 calories kahapon". */
const PAST = claim('(?<!\\p{L})(?:yesterday|last (?:night|week|month|year|time|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\\p{L}+ (?:days?|weeks?|months?) ago|earlier today|this morning|kahapon|kanina|kagabi|noong|nung|nakaraang?|gahapon|niaging|ganiha|ayer|anoche|pasad[oa]|kemarin|lalu|hier|dernière?|gestern|letzte\\p{L}*|ontem|昨日|昨天|先週|上周|어제)(?!\\p{L})');
/** "If your weight is 70 kg" is an example only when the claim follows the "if" in the same clause. */
const CONDITION = claim('(?<!\\p{L})(?:if|suppose|say|kung|kapag|pag|si|wenn|kalau|jika|se)(?!\\p{L})[^,;:.!?\\n]*$');

function claims(sentence: string) {
  if (PAST.test(sentence) && hasNumber(sentence)) return true;
  return CLAIMS.some(pattern => { const found = pattern.exec(sentence); return found && !CONDITION.test(sentence.slice(0, found.index)); });
}
const PERSON = claim('(?<!\\p{L})(?:you|your|yours|you\'re|you\'ve|ka|ikaw|mo|mong|iyo|iyong|kang|imo|imong|nimo)(?!\\p{L})');
/** Sentences end at punctuation followed by a space, so "18.5" stays whole. */
const keep = (answer: string, allowed: (sentence: string) => boolean) => answer.split(/((?<=[.!?])\s+|(?<=[。！？])|\n+)/).filter(part => !part?.trim() || allowed(part)).join('').replace(/ {2,}/g, ' ').trim();

/** General advice is written without seeing any record, so a sentence that states one is invented. */
export const adviceOnly = (answer: string) => keep(answer, sentence => !claims(sentence));
/** Beside real records, no sentence may give the person a figure. Where the wording cannot be read, none with a figure stays. */
export const adviceBesideRecords = (answer: string, language: string) => keep(answer, sentence => !claims(sentence) && !(hasNumber(sentence) && (!['en', 'fil', 'ceb'].includes(language) || PERSON.test(sentence))));
