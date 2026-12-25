/**
 * Fightcord countries (4.3)
 *
 * Every country by region, with its name in Fightcord's languages: English | Portuguese | Spanish.
 * (Listed here because Chromium 80, in some Fightcades, has no Intl.DisplayNames.)
 *
 * Used by the challenge filters' country picker and the member list's "My region".
 */
'use strict';

// region (translated where it's shown) -> ISO 3166 code -> names
const REGIONS = {
    'Europe': {
        ad: "Andorra|Andorra|Andorra",
        al: "Albania|Albânia|Albania",
        at: "Austria|Áustria|Austria",
        ax: "Åland Islands|Ilhas Aland|Islas Aland",
        ba: "Bosnia & Herzegovina|Bósnia e Herzegovina|Bosnia y Herzegovina",
        be: "Belgium|Bélgica|Bélgica",
        bg: "Bulgaria|Bulgária|Bulgaria",
        by: "Belarus|Bielorrússia|Bielorrusia",
        ch: "Switzerland|Suíça|Suiza",
        cy: "Cyprus|Chipre|Chipre",
        cz: "Czechia|Tchéquia|Chequia",
        de: "Germany|Alemanha|Alemania",
        dk: "Denmark|Dinamarca|Dinamarca",
        ee: "Estonia|Estônia|Estonia",
        es: "Spain|Espanha|España",
        fi: "Finland|Finlândia|Finlandia",
        fo: "Faroe Islands|Ilhas Faroé|Islas Feroe",
        fr: "France|França|Francia",
        gb: "United Kingdom|Reino Unido|Reino Unido",
        gg: "Guernsey|Guernsey|Guernesey",
        gi: "Gibraltar|Gibraltar|Gibraltar",
        gr: "Greece|Grécia|Grecia",
        hr: "Croatia|Croácia|Croacia",
        hu: "Hungary|Hungria|Hungría",
        ie: "Ireland|Irlanda|Irlanda",
        im: "Isle of Man|Ilha de Man|Isla de Man",
        'is': "Iceland|Islândia|Islandia",
        it: "Italy|Itália|Italia",
        je: "Jersey|Jersey|Jersey",
        li: "Liechtenstein|Liechtenstein|Liechtenstein",
        lt: "Lithuania|Lituânia|Lituania",
        lu: "Luxembourg|Luxemburgo|Luxemburgo",
        lv: "Latvia|Letônia|Letonia",
        mc: "Monaco|Mônaco|Mónaco",
        md: "Moldova|Moldávia|Moldavia",
        me: "Montenegro|Montenegro|Montenegro",
        mk: "North Macedonia|Macedônia do Norte|Macedonia del Norte",
        mt: "Malta|Malta|Malta",
        nl: "Netherlands|Países Baixos|Países Bajos",
        no: "Norway|Noruega|Noruega",
        pl: "Poland|Polônia|Polonia",
        pt: "Portugal|Portugal|Portugal",
        ro: "Romania|Romênia|Rumanía",
        rs: "Serbia|Sérvia|Serbia",
        ru: "Russia|Rússia|Rusia",
        se: "Sweden|Suécia|Suecia",
        si: "Slovenia|Eslovênia|Eslovenia",
        sk: "Slovakia|Eslováquia|Eslovaquia",
        sm: "San Marino|San Marino|San Marino",
        ua: "Ukraine|Ucrânia|Ucrania",
        va: "Vatican City|Cidade do Vaticano|Ciudad del Vaticano",
        xk: "Kosovo|Kosovo|Kosovo"
    },
    'North America': {
        us: "United States|Estados Unidos|Estados Unidos",
        ca: "Canada|Canadá|Canadá",
        mx: "Mexico|México|México",
        gt: "Guatemala|Guatemala|Guatemala",
        bz: "Belize|Belize|Belice",
        sv: "El Salvador|El Salvador|El Salvador",
        hn: "Honduras|Honduras|Honduras",
        ni: "Nicaragua|Nicarágua|Nicaragua",
        cr: "Costa Rica|Costa Rica|Costa Rica",
        pa: "Panama|Panamá|Panamá",
        cu: "Cuba|Cuba|Cuba",
        'do': "Dominican Republic|República Dominicana|República Dominicana",
        ht: "Haiti|Haiti|Haití",
        jm: "Jamaica|Jamaica|Jamaica",
        pr: "Puerto Rico|Porto Rico|Puerto Rico",
        bs: "Bahamas|Bahamas|Bahamas",
        bb: "Barbados|Barbados|Barbados",
        tt: "Trinidad & Tobago|Trinidad e Tobago|Trinidad y Tobago",
        ag: "Antigua & Barbuda|Antígua e Barbuda|Antigua y Barbuda",
        dm: "Dominica|Dominica|Dominica",
        gd: "Grenada|Granada|Granada",
        kn: "St. Kitts & Nevis|São Cristóvão e Névis|San Cristóbal y Nieves",
        lc: "St. Lucia|Santa Lúcia|Santa Lucía",
        vc: "St. Vincent & Grenadines|São Vicente e Granadinas|San Vicente y las Granadinas",
        aw: "Aruba|Aruba|Aruba",
        cw: "Curaçao|Curaçao|Curazao",
        bq: "Caribbean Netherlands|Países Baixos Caribenhos|Caribe neerlandés",
        sx: "Sint Maarten|Sint Maarten|Sint Maarten",
        bm: "Bermuda|Bermudas|Bermudas",
        ky: "Cayman Islands|Ilhas Cayman|Islas Caimán",
        tc: "Turks & Caicos Islands|Ilhas Turcas e Caicos|Islas Turcas y Caicos",
        vg: "British Virgin Islands|Ilhas Virgens Britânicas|Islas Vírgenes Británicas",
        vi: "U.S. Virgin Islands|Ilhas Virgens Americanas|Islas Vírgenes de EE. UU.",
        gl: "Greenland|Groenlândia|Groenlandia",
        pm: "St. Pierre & Miquelon|São Pedro e Miquelão|San Pedro y Miquelón",
        mq: "Martinique|Martinica|Martinica",
        gp: "Guadeloupe|Guadalupe|Guadalupe",
        ms: "Montserrat|Montserrat|Montserrat",
        ai: "Anguilla|Anguila|Anguila",
        bl: "St. Barthélemy|São Bartolomeu|San Bartolomé",
        mf: "St. Martin|São Martinho|San Martín"
    },
    'South America': {
        ar: "Argentina|Argentina|Argentina",
        bo: "Bolivia|Bolívia|Bolivia",
        br: "Brazil|Brasil|Brasil",
        cl: "Chile|Chile|Chile",
        co: "Colombia|Colômbia|Colombia",
        ec: "Ecuador|Equador|Ecuador",
        fk: "Falkland Islands|Ilhas Malvinas|Islas Malvinas",
        gf: "French Guiana|Guiana Francesa|Guayana Francesa",
        gy: "Guyana|Guiana|Guyana",
        pe: "Peru|Peru|Perú",
        py: "Paraguay|Paraguai|Paraguay",
        sr: "Suriname|Suriname|Surinam",
        uy: "Uruguay|Uruguai|Uruguay",
        ve: "Venezuela|Venezuela|Venezuela"
    },
    'Asia': {
        af: "Afghanistan|Afeganistão|Afganistán",
        am: "Armenia|Armênia|Armenia",
        az: "Azerbaijan|Azerbaijão|Azerbaiyán",
        bh: "Bahrain|Barein|Baréin",
        bd: "Bangladesh|Bangladesh|Bangladés",
        bt: "Bhutan|Butão|Bután",
        bn: "Brunei|Brunei|Brunéi",
        kh: "Cambodia|Camboja|Camboya",
        cn: "China|China|China",
        ge: "Georgia|Geórgia|Georgia",
        hk: "Hong Kong|Hong Kong|Hong Kong",
        'in': "India|Índia|India",
        id: "Indonesia|Indonésia|Indonesia",
        ir: "Iran|Irã|Irán",
        iq: "Iraq|Iraque|Irak",
        il: "Israel|Israel|Israel",
        jp: "Japan|Japão|Japón",
        jo: "Jordan|Jordânia|Jordania",
        kz: "Kazakhstan|Cazaquistão|Kazajistán",
        kw: "Kuwait|Kuwait|Kuwait",
        kg: "Kyrgyzstan|Quirguistão|Kirguistán",
        la: "Laos|Laos|Laos",
        lb: "Lebanon|Líbano|Líbano",
        mo: "Macao|Macau|Macao",
        my: "Malaysia|Malásia|Malasia",
        mv: "Maldives|Maldivas|Maldivas",
        mn: "Mongolia|Mongólia|Mongolia",
        mm: "Myanmar|Mianmar|Myanmar",
        np: "Nepal|Nepal|Nepal",
        kp: "North Korea|Coreia do Norte|Corea del Norte",
        om: "Oman|Omã|Omán",
        pk: "Pakistan|Paquistão|Pakistán",
        ps: "Palestine|Palestina|Palestina",
        ph: "Philippines|Filipinas|Filipinas",
        qa: "Qatar|Catar|Catar",
        sa: "Saudi Arabia|Arábia Saudita|Arabia Saudí",
        sg: "Singapore|Singapura|Singapur",
        kr: "South Korea|Coreia do Sul|Corea del Sur",
        lk: "Sri Lanka|Sri Lanka|Sri Lanka",
        sy: "Syria|Síria|Siria",
        tw: "Taiwan|Taiwan|Taiwán",
        tj: "Tajikistan|Tadjiquistão|Tayikistán",
        th: "Thailand|Tailândia|Tailandia",
        tl: "Timor-Leste|Timor-Leste|Timor-Leste",
        tr: "Turkey|Turquia|Turquía",
        tm: "Turkmenistan|Turcomenistão|Turkmenistán",
        ae: "United Arab Emirates|Emirados Árabes Unidos|Emiratos Árabes Unidos",
        uz: "Uzbekistan|Uzbequistão|Uzbekistán",
        vn: "Vietnam|Vietnã|Vietnam",
        ye: "Yemen|Iêmen|Yemen"
    },
    'Africa': {
        dz: "Algeria|Argélia|Argelia",
        ao: "Angola|Angola|Angola",
        bj: "Benin|Benin|Benín",
        bw: "Botswana|Botsuana|Botsuana",
        bf: "Burkina Faso|Burquina Faso|Burkina Faso",
        bi: "Burundi|Burundi|Burundi",
        cm: "Cameroon|Camarões|Camerún",
        cv: "Cape Verde|Cabo Verde|Cabo Verde",
        cf: "Central African Republic|República Centro-Africana|República Centroafricana",
        td: "Chad|Chade|Chad",
        km: "Comoros|Comores|Comoras",
        cg: "Congo|Congo|Congo",
        cd: "DR Congo|RD Congo|RD Congo",
        ci: "Côte d'Ivoire|Costa do Marfim|Costa de Marfil",
        dj: "Djibouti|Djibuti|Yibuti",
        eg: "Egypt|Egito|Egipto",
        gq: "Equatorial Guinea|Guiné Equatorial|Guinea Ecuatorial",
        er: "Eritrea|Eritreia|Eritrea",
        et: "Ethiopia|Etiópia|Etiopía",
        ga: "Gabon|Gabão|Gabón",
        gm: "Gambia|Gâmbia|Gambia",
        gh: "Ghana|Gana|Ghana",
        gn: "Guinea|Guiné|Guinea",
        gw: "Guinea-Bissau|Guiné-Bissau|Guinea-Bisáu",
        ke: "Kenya|Quênia|Kenia",
        ls: "Lesotho|Lesoto|Lesoto",
        lr: "Liberia|Libéria|Liberia",
        ly: "Libya|Líbia|Libia",
        mg: "Madagascar|Madagascar|Madagascar",
        mw: "Malawi|Malaui|Malaui",
        ml: "Mali|Mali|Mali",
        mr: "Mauritania|Mauritânia|Mauritania",
        mu: "Mauritius|Maurício|Mauricio",
        ma: "Morocco|Marrocos|Marruecos",
        mz: "Mozambique|Moçambique|Mozambique",
        na: "Namibia|Namíbia|Namibia",
        ne: "Niger|Níger|Níger",
        ng: "Nigeria|Nigéria|Nigeria",
        rw: "Rwanda|Ruanda|Ruanda",
        st: "São Tomé & Príncipe|São Tomé e Príncipe|Santo Tomé y Príncipe",
        sn: "Senegal|Senegal|Senegal",
        sc: "Seychelles|Seicheles|Seychelles",
        sl: "Sierra Leone|Serra Leoa|Sierra Leona",
        so: "Somalia|Somália|Somalia",
        za: "South Africa|África do Sul|Sudáfrica",
        ss: "South Sudan|Sudão do Sul|Sudán del Sur",
        sd: "Sudan|Sudão|Sudán",
        sz: "Eswatini|Essuatíni|Esuatini",
        tz: "Tanzania|Tanzânia|Tanzania",
        tg: "Togo|Togo|Togo",
        tn: "Tunisia|Tunísia|Túnez",
        ug: "Uganda|Uganda|Uganda",
        zm: "Zambia|Zâmbia|Zambia",
        zw: "Zimbabwe|Zimbábue|Zimbabue",
        eh: "Western Sahara|Saara Ocidental|Sáhara Occidental",
        re: "Réunion|Reunião|Reunión",
        yt: "Mayotte|Mayotte|Mayotte",
        sh: "St. Helena|Santa Helena|Santa Elena"
    },
    'Oceania': {
        au: "Australia|Austrália|Australia",
        nz: "New Zealand|Nova Zelândia|Nueva Zelanda",
        fj: "Fiji|Fiji|Fiyi",
        pg: "Papua New Guinea|Papua-Nova Guiné|Papúa Nueva Guinea",
        sb: "Solomon Islands|Ilhas Salomão|Islas Salomón",
        vu: "Vanuatu|Vanuatu|Vanuatu",
        nc: "New Caledonia|Nova Caledônia|Nueva Caledonia",
        pf: "French Polynesia|Polinésia Francesa|Polinesia Francesa",
        ws: "Samoa|Samoa|Samoa",
        to: "Tonga|Tonga|Tonga",
        ki: "Kiribati|Quiribati|Kiribati",
        fm: "Micronesia|Micronésia|Micronesia",
        mh: "Marshall Islands|Ilhas Marshall|Islas Marshall",
        pw: "Palau|Palau|Palaos",
        nr: "Nauru|Nauru|Nauru",
        tv: "Tuvalu|Tuvalu|Tuvalu",
        ck: "Cook Islands|Ilhas Cook|Islas Cook",
        nu: "Niue|Niue|Niue",
        gu: "Guam|Guam|Guam",
        mp: "Northern Mariana Islands|Ilhas Marianas do Norte|Islas Marianas del Norte",
        'as': "American Samoa|Samoa Americana|Samoa Americana"
    }
};

// what people also type
const ALSO = {
    us: 'usa america', gb: 'uk england scotland wales great britain', nl: 'holland', tr: 'turkiye', ae: 'uae', cz: 'czech republic',
    mm: 'burma', cd: 'drc zaire', ci: 'ivory coast', sz: 'swaziland', mk: 'macedonia', tl: 'east timor', cv: 'cape verde', va: 'vatican', kr: 'korea'
};

const LANG = { en: 0, pt: 1, es: 2 };
const REGION_OF = {}, NAMES = {};
Object.keys(REGIONS).forEach(r => Object.keys(REGIONS[r]).forEach(cc => { REGION_OF[cc] = r; NAMES[cc] = REGIONS[r][cc].split('|'); }));

const low = (cc) => String(cc || '').toLowerCase();
const plain = (s) => low(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const continentOf = (cc) => REGION_OF[low(cc)] || null;
const nameOf = (cc, lang) => { const n = NAMES[low(cc)]; return n ? n[LANG[lang] || 0] : String(cc || '').toUpperCase(); };
// a region's codes, by name
const codesOf = (region, lang) => Object.keys(REGIONS[region] || {}).sort((a, b) => plain(nameOf(a, lang)) < plain(nameOf(b, lang)) ? -1 : 1);

// what you typed -> codes, best first: the start of a name, then of a later word, then anywhere (3 letters or more).
// Any language's name counts, and so does the code itself.
function find(q, lang) {
    const s = plain(q).trim();
    if (!s) return [];
    const score = (cc) => {
        const also = ALSO[cc] ? ALSO[cc].split(' ') : [];
        if (cc === s || also.includes(s)) return 0;
        const names = [plain(nameOf(cc, lang))].concat(NAMES[cc].map(plain), also);
        if (names.some(n => n.startsWith(s))) return names[0].startsWith(s) ? 1 : 2;
        if (names.some(n => n.split(/[ '-]+/).some(w => w.startsWith(s)))) return 3;
        return s.length > 2 && names.some(n => n.includes(s)) ? 4 : 9;
    };
    return Object.keys(NAMES).map(cc => [score(cc), plain(nameOf(cc, lang)), cc]).filter(x => x[0] < 9)
        .sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)).map(x => x[2]);
}

module.exports = { id: 'countries', name: 'Countries', start() {}, regions: Object.keys(REGIONS), continentOf, nameOf, codesOf, find, known: (cc) => !!NAMES[low(cc)] };
