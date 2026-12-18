// Public lists the form offers. The names come from the United Nations Statistics Division (ISIC Rev. 4 sections, CPC Ver. 2.1 divisions).
const CODES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const names = new Intl.DisplayNames(['en'], { type: 'region' });
export const countries = CODES.map((c) => [c, names.of(c)]).sort((a, b) => a[1].localeCompare(b[1], 'en'));

export const activities = { id: 'https://unstats.un.org/unsd/classifications/Econ/isic', name: 'ISIC', items: [
  ['A', 'Agriculture, forestry and fishing'], ['B', 'Mining and quarrying'], ['C', 'Manufacturing'], ['D', 'Electricity, gas, steam and air conditioning supply'],
  ['E', 'Water supply; sewerage, waste management and remediation activities'], ['F', 'Construction'], ['G', 'Wholesale and retail trade; repair of motor vehicles and motorcycles'],
  ['H', 'Transportation and storage'], ['I', 'Accommodation and food service activities'], ['J', 'Information and communication'], ['K', 'Financial and insurance activities'],
  ['L', 'Real estate activities'], ['M', 'Professional, scientific and technical activities'], ['N', 'Administrative and support service activities'],
  ['O', 'Public administration and defence; compulsory social security'], ['P', 'Education'], ['Q', 'Human health and social work activities'], ['R', 'Arts, entertainment and recreation'],
  ['S', 'Other service activities'], ['T', 'Activities of households as employers'], ['U', 'Activities of extraterritorial organizations and bodies']] };

export const materials = { id: 'https://unstats.un.org/unsd/classifications/Econ/cpc', name: 'CPC', items: [
  ['01', 'Products of agriculture, horticulture and market gardening'], ['02', 'Live animals and animal products (excluding meat)'], ['03', 'Forestry and logging products'], ['04', 'Fish and other fishing products'],
  ['11', 'Coal and peat'], ['12', 'Crude petroleum and natural gas'], ['14', 'Metal ores'], ['15', 'Stone, sand and clay'], ['16', 'Other minerals'], ['18', 'Natural water'],
  ['26', 'Yarn and thread; woven and tufted textile fabrics'], ['31', 'Products of wood, cork, straw and plaiting materials'], ['32', 'Pulp, paper and paper products'],
  ['34', 'Basic chemicals'], ['35', 'Other chemical products; man-made fibres'], ['36', 'Rubber and plastics products'], ['37', 'Glass and glass products and other non-metallic products'], ['39', 'Wastes or scraps'],
  ['41', 'Basic metals'], ['42', 'Fabricated metal products, except machinery and equipment']] };
