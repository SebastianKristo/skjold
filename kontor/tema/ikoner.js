/*
 * Skjold Kontor – egne strek-ikoner for båndet, menyene og statuslinja i redigeringsmotoren.
 *
 * Tegnet for Skjold (MIT), på et rutenett på 24 × 24 med runde ender og samme strektykkelse, så hele båndet får ett
 * rolig uttrykk. Ingen farger: ikonene følger teksten (lys i mørkt tema, mørk i lyst tema).
 *
 * Slik virker det: motoren henter hvert ikon med app.LOUtil.getImageURL('lc_<kommando>.svg'). Den byttes ut her, så
 * kommandoene som finnes under, får Skjolds ikon. Resten beholder motorens ikon, men i gråtoner (skjold.css), så de
 * ikke stikker seg ut. Finnes ikke grepet (en annen motorversjon), skjer ingenting.
 * Legges foran branding.js i samme fil (Dockerfile).
 */
var skjoldIkoner = (function () {
  var SIDE = '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/>';
  var ARK = '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/>';
  var RUTE = '<rect x="3.5" y="4" width="17" height="16" rx="1.5"/>';
  var BOBLE = '<path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z"/>';
  var LUPE = '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>';
  var LAGRE = '<path d="M5 3.5h11l3.5 3.5v12a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M7.5 3.5v5h8v-5M7.5 20.5v-6h9v6"/>';
  var I = {
    // utklipp og formatering
    paste: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><rect x="9" y="2.8" width="6" height="3.6" rx="1"/><path d="M9 11h6M9 14.5h4"/>',
    cut: '<circle cx="6.5" cy="17.5" r="2.8"/><circle cx="17.5" cy="17.5" r="2.8"/><path d="M8.6 15.6 18 4M15.4 15.6 6 4"/>',
    copy: '<rect x="8.5" y="8.5" width="11.5" height="12" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2h2.5"/>',
    formatpaintbrush: '<rect x="4" y="3.5" width="13" height="5" rx="1.5"/><path d="M17 6h2.5v4.5H11v3"/><rect x="9.5" y="13.5" width="3" height="7" rx="1"/>',
    bold: '<path d="M7 4.5h5.5a3.75 3.75 0 0 1 0 7.5H7zM7 12h6.5a4 4 0 0 1 0 8H7z" stroke-width="2"/>',
    italic: '<path d="M10 4.5h8M6 19.5h8M14.5 4.5l-5 15"/>',
    underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20.5h14"/>',
    strikeout: '<path d="M16.5 7c-.7-1.6-2.3-2.6-4.5-2.6-2.8 0-4.5 1.4-4.5 3.3 0 1.4.8 2.3 2 2.9M15.6 14c.6.6.9 1.3.9 2 0 2.2-2 3.6-4.5 3.6-2.4 0-4.2-1-5-2.8M4 12h16"/>',
    subscript: '<path d="m4 6 8 10M12 6 4 16"/><path d="M15.5 15c0-1 .8-1.7 1.9-1.7s1.9.7 1.9 1.6c0 1.7-3.8 2.6-3.8 4.6h3.9"/>',
    superscript: '<path d="m4 8 8 10M12 8 4 18"/><path d="M15.5 5.5c0-1 .8-1.7 1.9-1.7s1.9.7 1.9 1.6c0 1.7-3.8 2.6-3.8 4.6h3.9"/>',
    grow: '<path d="m3 19 5-14 5 14M4.8 14h6.4M16 8.5l2.5-2.5L21 8.5"/>',
    shrink: '<path d="m3 19 5-14 5 14M4.8 14h6.4M16 6l2.5 2.5L21 6"/>',
    resetattributes: '<path d="M5 5h11M10.5 5 7.5 19M14 14l6 6M20 14l-6 6"/>',
    color: '<path d="m6.5 16.5 5.5-12 5.5 12M8.6 12h6.8"/><path d="M4.5 20.5h15"/>',
    charbackcolor: '<path d="m9.5 14.5-2.5 2.5v2.5h3l2.5-2.5"/><path d="m9.5 14.5 7-10 3.5 3.5-7.5 6.5z"/><path d="M4 21h16"/>',
    defaultbullet: '<circle cx="5" cy="6.5" r=".9" fill="currentColor"/><circle cx="5" cy="12" r=".9" fill="currentColor"/><circle cx="5" cy="17.5" r=".9" fill="currentColor"/><path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20"/>',
    defaultnumbering: '<path d="M10.5 6.5H20M10.5 12H20M10.5 17.5H20"/><path d="M4.5 5.2 6 4.5v4"/><path d="M4.3 14.2c.3-.6.9-.9 1.5-.9.8 0 1.4.5 1.4 1.2 0 1.2-2.9 1.7-2.9 3.2h3"/>',
    setoutline: '<path d="M4 6h2M9 6h11M7 12h2M12 12h8M10 18h2M15 18h5"/>',
    incrementindent: '<path d="M4 4.5h16M11 9.5h9M11 14.5h9M4 19.5h16M4 9l3 3-3 3"/>',
    decrementindent: '<path d="M4 4.5h16M11 9.5h9M11 14.5h9M4 19.5h16M7 9l-3 3 3 3"/>',
    leftpara: '<path d="M4 5h16M4 10h10M4 15h16M4 20h10"/>',
    centerpara: '<path d="M4 5h16M7 10h10M4 15h16M7 20h10"/>',
    rightpara: '<path d="M4 5h16M10 10h10M4 15h16M10 20h10"/>',
    justifypara: '<path d="M4 5h16M4 10h16M4 15h16M4 20h16"/>',
    linespacing: '<path d="M11 5.5h9M11 12h9M11 18.5h9M6 4v16M3.5 6.5 6 4l2.5 2.5M3.5 17.5 6 20l2.5-2.5"/>',
    backgroundcolor: '<path d="m5 11 6.5-6.5 7 7L12 18a1.5 1.5 0 0 1-2 0l-5-5a1.5 1.5 0 0 1 0-2z"/><path d="M5.5 11.5H18M20 15s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z"/>',
    setborderstyle: '<rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="2 2.4"/><path d="M4 20h16"/>',
    controlcodes: '<path d="M10.5 20V4.5M15.5 20V4.5M19 4.5H9.5a4.25 4.25 0 0 0 0 8.5h1"/>',
    sortascending: '<path d="M7 4v16M4 17l3 3 3-3M13.5 6h7M13.5 11h5M13.5 16h3"/>',
    sortdescending: '<path d="M7 4v16M4 17l3 3 3-3M13.5 6h3M13.5 11h5M13.5 16h7"/>',
    // sett inn
    insertpagebreak: '<path d="M6 9V4.5h12V9M6 15v4.5h12V15M3.5 12h2M8 12h2M12 12h2M16 12h2M20 12h.5"/>',
    inserttable: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10M15 9.5v10"/>',
    insertgraphic: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5.5-5 4 3.5 2.5-2 4.5 4"/>',
    insertobjectchart: '<path d="M4 20h16M7 20v-6M12 20V6M17 20v-9"/>',
    hyperlinkdialog: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
    insertannotation: BOBLE + '<path d="M12 7.8v5M9.5 10.3h5"/>',
    insertpageheader: ARK + '<path d="M5 8.5h14M8 12.5h8M8 15.5h5"/>',
    insertpagefooter: ARK + '<path d="M5 15.5h14M8 7.5h8M8 10.5h5"/>',
    headerandfooter: ARK + '<path d="M5 7.5h14M5 16.5h14"/>',
    pagenumberwizard: ARK + '<path d="m10.5 9-1 7M14.5 9l-1 7M8.5 11.3h7M8 13.8h7"/>',
    drawtext: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M8.5 8.5h7M12 8.5v7.5"/>',
    fontworkgalleryfloater: '<path d="M4 19c2.5-1 3.5-13 7-13 2.5 0 2 9 4.5 9 1.5 0 2.5-2.5 4.5-4"/><path d="M6 13.5h6"/>',
    charmapcontrol: '<path d="M5 19.5h4v-2.2A6.5 6.5 0 1 1 15 17.3v2.2h4"/>',
    insertobjectstarmath: '<path d="M5 7.5h14M9 7.5V19M15 7.5v9.5a2 2 0 0 0 3 1.5"/>',
    insertfieldctrl: '<path d="M8 5.5c-1.5 0-2 .7-2 2v2.3c0 1-.6 2.2-1.5 2.2.9 0 1.5 1.2 1.5 2.2v2.3c0 1.3.5 2 2 2M16 5.5c1.5 0 2 .7 2 2v2.3c0 1 .6 2.2 1.5 2.2-.9 0-1.5 1.2-1.5 2.2v2.3c0 1.3-.5 2-2 2"/>',
    insertmultiindex: '<path d="M4 5.5h2M9 5.5h11M6 10.5h2M11 10.5h9M6 15.5h2M11 15.5h9M4 20h2M9 20h11"/>',
    insertfootnote: '<path d="M4 6h10M4 10.5h10M4 15h6"/><path d="M17.5 4.8 19 4v5"/><path d="M4 20h16" stroke-dasharray="2 2"/>',
    insertendnote: '<path d="M4 6h16M4 10.5h16"/><path d="M4 16h10" stroke-dasharray="2 2"/><path d="M17.5 15.3 19 14.5v5"/>',
    insertbookmark: '<path d="M7 3.5h10v17l-5-3.5-5 3.5z"/>',
    insertreferencefield: '<rect x="3.5" y="4" width="10" height="13" rx="1.5"/><path d="M16 10.5h5M19 8.5l2 2-2 2M7 20h14"/>',
    insertcaptiondialog: '<rect x="4" y="3.5" width="16" height="11" rx="1.5"/><path d="m4.5 13 4.5-4 3.5 3 2.5-2 4.5 3.5M6 18h12M8 21h8"/>',
    basicshapes: '<circle cx="9" cy="9.5" r="5.5"/><rect x="11.5" y="11.5" width="9" height="9" rx="1.5"/>',
    line: '<path d="M5 19 19 5"/>',
    insertsection: '<path d="M4 6.5h16M4 17.5h16"/><path d="M4 12h16" stroke-dasharray="2 2"/>',
    insertframe: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><rect x="7.5" y="7.5" width="9" height="9" rx="1"/>',
    insertdatefield: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    // oppsett
    pagedialog: ARK + '<rect x="8.5" y="7.5" width="7" height="9" stroke-dasharray="1.8 1.8"/>',
    pagemargin: ARK + '<path d="M5 7.5h14M5 16.5h14M8.5 3.5v17M15.5 3.5v17" stroke-dasharray="1.6 1.8"/>',
    orientation: '<rect x="3.5" y="7" width="13" height="10" rx="1.5"/><path d="M19.5 9.5V6a2 2 0 0 0-2-2H14M16 2l-2 2 2 2"/>',
    pagesize: ARK + '<path d="M9 9.5h6M9 13h6M9 16.5h3"/>',
    formatcolumns: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 4v16M6.5 8h3M6.5 11h3M6.5 14h3M14.5 8h3M14.5 11h3M14.5 14h3"/>',
    hyphenate: '<path d="M4 6.5h16M4 12h11M17.5 12H20M4 17.5h9"/>',
    linenumberingdialog: '<path d="M10.5 6.5H20M10.5 12H20M10.5 17.5H20"/><path d="M4.5 5.2 6 4.5v4"/><path d="M4.3 14.2c.3-.6.9-.9 1.5-.9.8 0 1.4.5 1.4 1.2 0 1.2-2.9 1.7-2.9 3.2h3"/>',
    watermark: ARK + '<path d="m8 16 8-8" stroke-dasharray="2 2"/>',
    themedialog: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.1-1.8-1.1-3 0-1 .8-1.8 1.8-1.8h2.2A3.8 3.8 0 0 0 20.5 10C20.5 6.4 16.7 3.5 12 3.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>',
    // korrektur
    spellingandgrammardialog: '<path d="m4 15 3.5-10L11 15M5.2 11.8h4.6"/><path d="m11.5 17 3 3 6-7"/>',
    thesaurusdialog: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/>',
    wordcountdialog: '<path d="M4 6h9M4 10h9M4 14h5"/><path d="M14.5 14h6M14.5 17.5h6M17 12l-1 8M20 12l-1 8"/>',
    trackchanges: '<path d="M13 3.5H6.5A1.5 1.5 0 0 0 5 5v14a1.5 1.5 0 0 0 1.5 1.5h4"/><path d="m14 20 .7-3 4.8-4.9a1.6 1.6 0 0 1 2.3 2.3L17 19.3z"/><path d="M8 8h6M8 11.5h4"/>',
    accepttrackedchange: '<path d="M5 12.5 9.5 17 19 7.5"/>',
    rejecttrackedchange: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    nexttrackedchange: '<path d="m9 6 6 6-6 6"/>',
    prevrecord: '<path d="m15 6-6 6 6 6"/>',
    comparedocuments: '<rect x="3.5" y="4" width="8" height="13" rx="1.2"/><rect x="12.5" y="7" width="8" height="13" rx="1.2"/>',
    protect: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5v-3a4 4 0 0 1 8 0v3"/>',
    deletecomment: BOBLE + '<path d="m9.8 8.3 4.4 4.4M14.2 8.3l-4.4 4.4"/>',
    showresolvedannotations: BOBLE + '<path d="m8.8 10.5 2.2 2.2 4.2-4.2"/>',
    translate: '<path d="M4 6h8M8 4v2M5.5 6c.5 3 2.5 5.5 5.5 7M10.5 6c-.5 3-2.5 6-6 8"/><path d="m12.5 20 3.5-8 3.5 8M13.6 17.5h4.8"/>',
    languagemenu: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
    accessibilitycheck: '<circle cx="12" cy="4.8" r="1.7"/><path d="M5 8.5c2.5.8 4.5 1 7 1s4.5-.2 7-1M12 9.5v4.5M12 14l-3 6.5M12 14l3 6.5"/>',
    // visning
    navigator: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    ruler: '<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6 8v3M9.5 8v2M13 8v3M16.5 8v2"/>',
    zoom: LUPE + '<path d="M8 10.5h5M10.5 8v5"/>',
    zoomminus: LUPE + '<path d="M8 10.5h5"/>',
    fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15"/>',
    browseview: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
    printlayout: SIDE + '<path d="M9 11h6M9 14h6M9 17h4"/>',
    // fil og felles
    undo: '<path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
    redo: '<path d="m15 14 4.5-4.5L15 5"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/>',
    save: LAGRE,
    saveas: LAGRE + '<path d="M18.5 16.5h3M20 15v3"/>',
    print: '<path d="M6.5 9V3.5h11V9"/><rect x="3.5" y="9" width="17" height="7.5" rx="1.5"/><path d="M6.5 14h11v6.5h-11z"/>',
    exportpdf: SIDE + '<path d="M12 10v6.5M9.5 14l2.5 2.5 2.5-2.5"/>',
    open: '<path d="M3.5 7.5V6A1.5 1.5 0 0 1 5 4.5h4l2 2h8A1.5 1.5 0 0 1 20.5 8v1"/><path d="M3.5 19.5 6 10.5h16l-2.5 9z"/>',
    recsearch: LUPE,
    searchreplace: LUPE + '<path d="M18 3.5v4h-4"/>',
    selectall: '<rect x="4" y="4" width="16" height="16" rx="1.5" stroke-dasharray="2.5 2.5"/>',
    // regneark
    startformula: '<path d="M4 9h16M4 15h16"/>',
    autosum: '<path d="M18 5.5V4H6l6.5 8L6 20h12v-1.5"/>',
    functiondialog: '<path d="M10.5 5.5c-1-1.5-3.5-1.2-3.8 1L5.5 18.5c-.3 2-2.5 2.3-3.3 1M4.5 10h5.5"/><path d="m13 11 7 8.5M20 11l-7 8.5"/>',
    datafilterautofilter: '<path d="M4 5h16l-6.2 7.5V19l-3.6 1.5v-8z"/>',
    datafilterstandardfilter: '<path d="M4 5h16l-6.2 7.5V19l-3.6 1.5v-8z"/><path d="M17 15h4M17 18.5h4"/>',
    mergecells: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M8 12h8M13.5 9.5 16 12l-2.5 2.5M10.5 9.5 8 12l2.5 2.5"/>',
    wraptext: '<path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2 2 2 2M4 18h5"/>',
    numberformatcurrency: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
    numberformatpercent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.3"/><circle cx="17" cy="17" r="2.3"/>',
    numberformatincdecimals: '<circle cx="4.5" cy="18" r=".9" fill="currentColor"/><rect x="7" y="11" width="4.5" height="8" rx="2.2"/><rect x="14" y="11" width="4.5" height="8" rx="2.2"/><path d="M13 5h8M18.5 2.5 21 5l-2.5 2.5"/>',
    numberformatdecdecimals: '<circle cx="4.5" cy="18" r=".9" fill="currentColor"/><rect x="7" y="11" width="4.5" height="8" rx="2.2"/><rect x="14" y="11" width="4.5" height="8" rx="2.2"/><path d="M21 5h-8M15.5 2.5 13 5l2.5 2.5"/>',
    numberformatstandard: '<path d="M5 9.5h14M5 14.5h14M10 5l-1.5 14M15.5 5 14 19"/>',
    numberformatdate: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    conditionalformatmenu: RUTE + '<path d="M3.5 9.5h17M3.5 15h17M10 4v16"/><path d="M13 12.2h4.5" stroke-width="3"/>',
    insertrowsbefore: '<path d="M4 6h16M4 18h16M12 9v6M9 12h6"/>',
    insertcolumnsbefore: '<path d="M6 4v16M18 4v16M12 9v6M9 12h6"/>',
    deleterows: '<path d="M4 6h16M4 18h16M9 12h6"/>',
    deletecolumns: '<path d="M6 4v16M18 4v16M9 12h6"/>',
    freezepanes: RUTE + '<path d="M3.5 9h17M9 4v16" stroke-width="2.2"/>',
    togglesheetgrid: RUTE + '<path d="M3.5 9.3h17M3.5 14.7h17M9.2 4v16M14.8 4v16"/>',
    validation: '<rect x="3.5" y="5" width="11" height="14" rx="1.5"/><path d="m13 14 2.5 2.5L21 11"/>',
    group: '<path d="M8 4H5.5v16H8M16 4h2.5v16H16M10 9h4M10 12h4M10 15h4"/>',
    ungroup: '<path d="M8 4H5.5v16H8M16 4h2.5v16H16M10 12h4"/>',
    definename: '<path d="M3.5 12.5V5A1.5 1.5 0 0 1 5 3.5h7.5l8.5 8.5-9 9z"/><circle cx="8" cy="8" r="1.4"/>',
    datapilotrun: RUTE + '<path d="M9 4v16M3.5 9.5h17M13 13.5h4.5V18"/>',
    calculate: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8 7.5h8v3H8z"/><circle cx="8.8" cy="14" r=".8" fill="currentColor"/><circle cx="12" cy="14" r=".8" fill="currentColor"/><circle cx="15.2" cy="14" r=".8" fill="currentColor"/><circle cx="8.8" cy="17.3" r=".8" fill="currentColor"/><circle cx="12" cy="17.3" r=".8" fill="currentColor"/><circle cx="15.2" cy="17.3" r=".8" fill="currentColor"/>',
    insertsparkline: '<path d="M3.5 15 8 10l4 3 4.5-6 4 4"/><path d="M3.5 20h17"/>',
    traceprecedents: RUTE + '<path d="M7 15.5 15 9.5M15 9.5h-3.5M15 9.5V13"/>',
    tracedependents: RUTE + '<path d="M17 15.5 9 9.5M9 9.5h3.5M9 9.5V13"/>',
    alignup: '<path d="M4 4h16M12 20V8M8 12l4-4 4 4"/>',
    alignvcenter: '<path d="M4 12h16M12 3v5M12 21v-5M9 5.5l3 2.5 3-2.5M9 18.5l3-2.5 3 2.5"/>',
    aligndown: '<path d="M4 20h16M12 4v12M8 12l4 4 4-4"/>',
    insertcell: RUTE + '<path d="M12 8.5v7M8.5 12h7"/>',
    sheetinsert: '<path d="M12 5v14M5 12h14"/>',
    // presentasjon (det vanligste)
    insertpage: '<rect x="3.5" y="5" width="17" height="11" rx="1.5"/><path d="M12 8v5M9.5 10.5h5M9 20h6M12 16v4"/>',
    presentation: '<path d="M3.5 4.5h17M5 4.5v10a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-10M12 16v4M9 20h6"/><path d="m10.5 8 4 2.3-4 2.2z"/>',
  };
  // Samme ikon for flere kommandoer.
  var SAMME = {
    outlinebullet: 'setoutline', formatbulletsmenu: 'defaultbullet', formatnumberingmenu: 'defaultnumbering',
    insertbreak: 'insertpagebreak', insertpagebreakmenu: 'insertpagebreak', inserttablemenu: 'inserttable', tabledialog: 'inserttable',
    insertimage: 'insertgraphic', insertgraphicmenu: 'insertgraphic', insertobjectchartfromfile: 'insertobjectchart',
    hyperlinkdialog2: 'hyperlinkdialog', inserthyperlink: 'hyperlinkdialog', insertcomment: 'insertannotation',
    textbox: 'drawtext', inserttextbox: 'drawtext', fontworkgallery: 'fontworkgalleryfloater', insertsymbol: 'charmapcontrol',
    specialcharacter: 'charmapcontrol', insertformula: 'insertobjectstarmath', insertmath: 'insertobjectstarmath',
    insertindexesentry: 'insertmultiindex', inserttoc: 'insertmultiindex', updateallindexes: 'insertmultiindex',
    footnotedialog: 'insertfootnote', insertfootnotemenu: 'insertfootnote', setreference: 'insertreferencefield',
    insertcrossreference: 'insertreferencefield', shapes: 'basicshapes', basicshapesellipse: 'basicshapes',
    pagesetup: 'pagedialog', pagemarginmenu: 'pagemargin', toggleorientation: 'orientation', orientationmenu: 'orientation',
    attributepagesize: 'pagesize', pagesizemenu: 'pagesize', pagecolumntype: 'formatcolumns', columnsmenu: 'formatcolumns',
    spellingdialog: 'spellingandgrammardialog', spelldialog: 'spellingandgrammardialog', spellonline: 'spellingandgrammardialog',
    trackchangesbar: 'trackchanges', showtrackedchanges: 'trackchanges', acceptalltrackedchanges: 'accepttrackedchange',
    acceptchanges: 'accepttrackedchange', rejectalltrackedchanges: 'rejecttrackedchange', previoustrackedchange: 'prevrecord',
    nextannotation: 'nexttrackedchange', previousannotation: 'prevrecord', protectdocument: 'protect', protecttrackedchanges: 'protect',
    deleteallannotation: 'deletecomment', deleteannotation: 'deletecomment', languagestatusmenu: 'languagemenu',
    morelanguages: 'languagemenu', showruler: 'ruler', zoomplus: 'zoom', zoomoptimal: 'zoom', zoom100percent: 'zoom',
    sidebardeck: 'sidebar', togglesidebar: 'sidebar', navigatordeck: 'navigator', normalviewmode: 'printlayout',
    exportas: 'exportpdf', exportdirecttopdf: 'exportpdf', downloadas: 'exportpdf', saveacopy: 'saveas', closedoc: 'open',
    searchdialog: 'searchreplace', findreplace: 'searchreplace', autosummenu: 'autosum', insertfunction: 'functiondialog',
    datasort: 'sortascending', tablesort: 'sortascending', datafilterspecialfilter: 'datafilterstandardfilter',
    datafilterremovefilter: 'datafilterautofilter', mergecellsmenu: 'mergecells', togglemergecells: 'mergecells',
    wraptextmenu: 'wraptext', numberformatdecimal: 'numberformatstandard', numberformatthousands: 'numberformatstandard',
    numberformatmenu: 'numberformatstandard', conditionalformatdialog: 'conditionalformatmenu', conditionalformateasy: 'conditionalformatmenu',
    insertrowsafter: 'insertrowsbefore', insertrows: 'insertrowsbefore', insertcolumnsafter: 'insertcolumnsbefore',
    insertcolumns: 'insertcolumnsbefore', deletecell: 'deleterows', freezepanesfirstrow: 'freezepanes', freezepanesfirstcolumn: 'freezepanes',
    freezepanesmenu: 'freezepanes', datavalidation: 'validation', groupoutlinemenu: 'group', insertname: 'definename',
    namemanager: 'definename', addname: 'definename', insertpivottable: 'datapilotrun', recalcpivottable: 'datapilotrun',
    calculatehard: 'calculate', calculatenow: 'calculate', cellverttop: 'alignup', cellvertcenter: 'alignvcenter',
    cellvertbottom: 'aligndown', aligntop: 'alignup', alignmiddle: 'alignvcenter', alignbottom: 'aligndown',
    insertcellsmenu: 'insertcell', newslide: 'insertpage', insertslide: 'insertpage', presentationcurrentslide: 'presentation',
    slideshow: 'presentation', duplicatepage: 'insertpage', formatpaintbrushmenu: 'formatpaintbrush', fontcolor: 'color',
    pasteunformatted: 'paste', pastespecial: 'paste', clearoutline: 'ungroup',
  };
  function navn(fil) {
    var m = /^lc_(.+)\.svg$/.exec(String(fil || ''));
    if (!m) return null;
    var n = m[1];
    if (I[n] || nettikon(n)) return n;
    if (SAMME[n]) return SAMME[n];
    return null;
  }
  /* Microsoft Fluent UI System Icons, @fluentui/svg-icons 1.1.348, 20 Regular.
MIT License

Copyright (c) 2020 Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
  */
  var nettikoner = Object.create(null);
  function leggTil(navn, bane) {
    var figur = '<g transform="scale(1.2)" fill="currentColor" stroke="none"><path fill-rule="evenodd" d="' + bane + '"/></g>';
    navn.split(' ').forEach(function (n) { nettikoner[n] = figur; });
  }
  leggTil('hjem', 'M9 2.39a1.5 1.5 0 0 1 2 0l5.5 4.94c.32.28.5.69.5 1.12v7.05c0 .83-.67 1.5-1.5 1.5H13a1.5 1.5 0 0 1-1.5-1.5V12a.5.5 0 0 0-.5-.5H9a.5.5 0 0 0-.5.5v3.5c0 .83-.67 1.5-1.5 1.5H4.5A1.5 1.5 0 0 1 3 15.5V8.45c0-.43.18-.84.5-1.12zm1.33.74a.5.5 0 0 0-.66 0l-5.5 4.94a.5.5 0 0 0-.17.38v7.05c0 .28.22.5.5.5H7a.5.5 0 0 0 .5-.5V12c0-.83.67-1.5 1.5-1.5h2c.83 0 1.5.67 1.5 1.5v3.5c0 .28.22.5.5.5h2.5a.5.5 0 0 0 .5-.5V8.45a.5.5 0 0 0-.17-.38z');
  leggTil('lagre save', 'M3 5c0-1.1.9-2 2-2h8.38a2 2 0 0 1 1.41.59l1.62 1.62A2 2 0 0 1 17 6.62V15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm2-1a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1v-4.5c0-.83.67-1.5 1.5-1.5h7c.83 0 1.5.67 1.5 1.5V16a1 1 0 0 0 1-1V6.62a1 1 0 0 0-.3-.7L14.1 4.28a1 1 0 0 0-.71-.29H13v2.5c0 .83-.67 1.5-1.5 1.5h-4A1.5 1.5 0 0 1 6 6.5V4zm2 0v2.5c0 .28.22.5.5.5h4a.5.5 0 0 0 .5-.5V4zm7 12v-4.5a.5.5 0 0 0-.5-.5h-7a.5.5 0 0 0-.5.5V16z');
  leggTil('angre undo', 'M5 2.5a.5.5 0 0 0-1 0v4.9c0 .33.27.6.6.6h4.9a.5.5 0 0 0 0-1H5.9l3.48-3.02a4 4 0 0 1 5.25 6.04l-8.17 7.1a.5.5 0 0 0 .65.76l8.17-7.1a5 5 0 0 0-6.56-7.55L5 6.46z');
  leggTil('gjør redo', 'M15 2.5a.5.5 0 0 1 1 0v4.9a.6.6 0 0 1-.6.6h-4.9a.5.5 0 0 1 0-1h3.6l-3.48-3.02a4 4 0 1 0-5.24 6.04l8.17 7.1a.5.5 0 1 1-.66.76l-8.17-7.1a5 5 0 1 1 6.56-7.55L15 6.46z');
  leggTil('skrivUt print', 'M5 4.5C5 3.67 5.67 3 6.5 3h7c.83 0 1.5.67 1.5 1.5V5h.5A2.5 2.5 0 0 1 18 7.5v5c0 .83-.67 1.5-1.5 1.5H15v1.5c0 .83-.67 1.5-1.5 1.5h-7A1.5 1.5 0 0 1 5 15.5V14H3.5A1.5 1.5 0 0 1 2 12.5v-5A2.5 2.5 0 0 1 4.5 5H5zM6 5h8v-.5a.5.5 0 0 0-.5-.5h-7a.5.5 0 0 0-.5.5zm-1 8v-1.5c0-.83.67-1.5 1.5-1.5h7c.83 0 1.5.67 1.5 1.5V13h1.5a.5.5 0 0 0 .5-.5v-5c0-.83-.67-1.5-1.5-1.5h-11C3.67 6 3 6.67 3 7.5v5c0 .28.22.5.5.5zm1.5-2a.5.5 0 0 0-.5.5v4c0 .28.22.5.5.5h7a.5.5 0 0 0 .5-.5v-4a.5.5 0 0 0-.5-.5z');
  leggTil('hake', 'M3.37 10.17a.5.5 0 0 0-.74.66l4 4.5c.19.22.52.23.72.02l10.5-10.5a.5.5 0 0 0-.7-.7L7.02 14.27z');
  leggTil('kommentar insertannotation', 'M10.48 13.84h4.92c.9 0 1.6-.71 1.6-1.56V5.57C17 4.7 16.3 4 15.4 4H4.6C3.7 4 3 4.71 3 5.57v6.7c0 .86.7 1.57 1.6 1.57h1.6V17zM6.8 17.8a1 1 0 0 1-1.4-.2 1 1 0 0 1-.2-.59v-2.17h-.6A2.6 2.6 0 0 1 2 12.28V5.57A2.6 2.6 0 0 1 4.6 3h10.8C16.84 3 18 4.15 18 5.57v6.7a2.6 2.6 0 0 1-2.6 2.57h-4.59z');
  leggTil('blyant', 'M17.18 2.93a2.97 2.97 0 0 0-4.26-.06l-9.37 9.38q-.5.5-.66 1.2l-.88 3.94a.5.5 0 0 0 .6.6l3.93-.87c.46-.1.9-.34 1.23-.68l9.36-9.36a2.97 2.97 0 0 0 .05-4.15m-3.55.65a1.97 1.97 0 1 1 2.8 2.8l-.68.66-2.8-2.79zm-1.38 1.38 2.8 2.8-7.99 7.97q-.31.31-.74.41l-3.16.7.7-3.18q.1-.41.4-.7z');
  leggTil('øye', 'M3.26 11.6A7 7 0 0 1 10 6c3.2 0 6.06 2.33 6.74 5.6a.5.5 0 0 0 .98-.2A8 8 0 0 0 10 5a8 8 0 0 0-7.72 6.4.5.5 0 0 0 .98.2M10 8a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7m-2.5 3.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0');
  leggTil('lukkøye', 'M2.85 2.15a.5.5 0 1 0-.7.7l3.5 3.5a8 8 0 0 0-3.37 5.05.5.5 0 1 0 .98.2 7 7 0 0 1 3.1-4.53l1.6 1.59a3.5 3.5 0 1 0 4.88 4.89l4.3 4.3a.5.5 0 0 0 .71-.7zm9.27 10.68a2.5 2.5 0 1 1-3.45-3.45zm-2-4.83 3.38 3.38A3.5 3.5 0 0 0 10.12 8M10 6q-.86 0-1.67.21l-.8-.8A8 8 0 0 1 10 5c3.7 0 6.94 2.67 7.72 6.4a.5.5 0 0 1-.98.2A7 7 0 0 0 10 6');
  leggTil('gjennomgang trackchanges', 'M11.5 8H16v-.59a2 2 0 0 0-.06-.4V7a1.5 1.5 0 0 0-.38-.65l-3.91-3.91A1.5 1.5 0 0 0 10.59 2H6a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h2.22l-.01-.03A2 2 0 0 1 8 17H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4v3.5c0 .83.67 1.5 1.5 1.5m0-1a.5.5 0 0 1-.5-.5V3.2L14.8 7zm3.3 2.55a1.87 1.87 0 1 1 2.65 2.64l-4.83 4.83a2 2 0 0 1-1.02.58l-1.5.37a.9.9 0 0 1-1.07-1.07l.37-1.5q.15-.6.58-1.02z');
  leggTil('ned', 'M15.85 7.65c.2.2.2.5 0 .7l-5.46 5.49a.55.55 0 0 1-.78 0L4.15 8.35a.5.5 0 1 1 .7-.7L10 12.8l5.15-5.16c.2-.2.5-.2.7 0');
  leggTil('del shareas', 'M9.5 3a.5.5 0 0 1 0 1H6a2 2 0 0 0-2 2v8c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2v-1.5a.5.5 0 0 1 1 0V14a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm3.8-.96a.5.5 0 0 1 .53.09l5 4.5a.5.5 0 0 1 0 .74l-5 4.5a.5.5 0 0 1-.83-.37V9.34c-1.4.13-2.67.78-3.7 1.6a10 10 0 0 0-2.2 2.5l-.15.28A.5.5 0 0 1 6 13.5c0-2.05.38-4.28 1.52-6.02A6.6 6.6 0 0 1 13 4.5V2.43a.5.5 0 0 1 .3-.39M14 5a.5.5 0 0 1-.5.5c-2.59 0-4.18 1.05-5.14 2.52a9 9 0 0 0-1.25 3.69 11 11 0 0 1 1.56-1.54 7.8 7.8 0 0 1 4.83-1.85c.28 0 .5.22.5.5v1.56L17.75 7 14 3.62z');
  leggTil('søk recsearch', 'M13.73 14.44a6.5 6.5 0 1 1 .7-.7l3.42 3.4a.5.5 0 0 1-.63.77l-.07-.06zm-.71-.71A5.5 5.5 0 0 0 15 9.5a5.5 5.5 0 1 0-1.98 4.23');
  leggTil('mer', 'M6.25 10a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0m5 0a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0M15 11.25a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5');
  leggTil('tilgjengelig accessibilitycheck', 'M8.5 4.5a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0M10 2a2.5 2.5 0 0 0-2.43 3.08l-2.1-.93c-.88-.4-1.92 0-2.32.88s0 1.92.88 2.31L7 8.66v2.29l-1.88 4.64a1.75 1.75 0 0 0 3.25 1.32l1.55-3.85.03-.04L10 13h.04l.03.05 1.56 3.84a1.75 1.75 0 0 0 3.24-1.3L13 10.95v-2.3l2.97-1.32c.88-.4 1.28-1.43.88-2.31a1.76 1.76 0 0 0-2.32-.88l-2.1.93A2.5 2.5 0 0 0 10 2M4.07 5.44a.76.76 0 0 1 1-.38l3.91 1.75a2.5 2.5 0 0 0 2.04 0l3.91-1.75c.38-.17.83 0 1 .38s0 .82-.37.99L12.6 7.75a1 1 0 0 0-.59.91v2.3a1 1 0 0 0 .07.37l1.87 4.64a.75.75 0 0 1-1.39.56L11 12.68c-.36-.9-1.64-.9-2 0l-1.56 3.85a.75.75 0 1 1-1.39-.56l1.88-4.65a1 1 0 0 0 .07-.37V8.66a1 1 0 0 0-.6-.91L4.45 6.43a.74.74 0 0 1-.37-.99');
  leggTil('minus', 'M3 10c0-.28.22-.5.5-.5h13a.5.5 0 0 1 0 1h-13A.5.5 0 0 1 3 10');
  leggTil('pluss', 'M10 2.5c.28 0 .5.22.5.5v6.5H17a.5.5 0 0 1 0 1h-6.5V17a.5.5 0 0 1-1 0v-6.5H3a.5.5 0 0 1 0-1h6.5V3c0-.28.22-.5.5-.5');
  leggTil('paste', 'M4.5 4h1.59c.2.58.76 1 1.41 1h3c.65 0 1.2-.42 1.41-1h1.59c.28 0 .5.22.5.5v1a.5.5 0 0 0 1 0v-1c0-.83-.67-1.5-1.5-1.5h-1.59c-.2-.58-.76-1-1.41-1h-3c-.65 0-1.2.42-1.41 1H4.5C3.67 3 3 3.67 3 4.5v12c0 .83.67 1.5 1.5 1.5h3a.5.5 0 0 0 0-1h-3a.5.5 0 0 1-.5-.5v-12c0-.28.22-.5.5-.5m3 0a.5.5 0 0 1 0-1h3a.5.5 0 0 1 0 1zm3 3C9.67 7 9 7.67 9 8.5v8c0 .83.67 1.5 1.5 1.5h5c.83 0 1.5-.67 1.5-1.5v-8c0-.83-.67-1.5-1.5-1.5zM10 8.5c0-.28.22-.5.5-.5h5c.28 0 .5.22.5.5v8a.5.5 0 0 1-.5.5h-5a.5.5 0 0 1-.5-.5z');
  leggTil('cut', 'M5.92 2.23a.5.5 0 0 0-.84.54L9.4 9.43l-1.92 2.96a3 3 0 1 0 .78.64L10 10.35l1.74 2.68a3 3 0 1 0 .78-.64zM14 17a2 2 0 1 1 0-4 2 2 0 0 1 0 4M4 15a2 2 0 1 1 4 0 2 2 0 0 1-4 0m7.2-6.49-.6-.92 3.48-5.36a.5.5 0 0 1 .84.54z');
  leggTil('copy', 'M7 7H5a2 2 0 0 0-2 2v6c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2h1a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h2zm8-5a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3zm-4 1a2 2 0 0 0-2 2v6c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z');
  leggTil('formatpaintbrush', 'M5.5 2a.5.5 0 0 0-.5.5V11c0 1.1.9 2 2 2h1v3a2 2 0 1 0 4 0v-3h1a2 2 0 0 0 2-2V2.5a.5.5 0 0 0-.5-.5zm.5 8h8v1a1 1 0 0 1-1 1h-1.5a.5.5 0 0 0-.5.5V16a1 1 0 1 1-2 0v-3.5a.5.5 0 0 0-.5-.5H7a1 1 0 0 1-1-1zm8-1H6V3h4v1.5a.5.5 0 0 0 1 0V3h1v2.5a.5.5 0 0 0 1 0V3h1z');
  leggTil('bold', 'M5.5 4.25C5.5 3.56 6.06 3 6.75 3h3.5a4 4 0 0 1 3.17 6.44c.9.7 1.58 1.8 1.58 3.31A4.23 4.23 0 0 1 10.75 17h-4c-.69 0-1.25-.56-1.25-1.25zM8 11v3.5h2.75c.81 0 1.75-.62 1.75-1.75S11.56 11 10.75 11zm0-2.5h2.25a1.5 1.5 0 1 0 0-3H8z');
  leggTil('italic', 'M16 3a.5.5 0 0 1 0 1h-3.16L8.23 16h3.27a.5.5 0 0 1 0 1H4a.5.5 0 0 1 0-1h3.16l4.61-12H8.5a.5.5 0 0 1 0-1z');
  leggTil('underline', 'M6 3.5a.5.5 0 0 0-1 0v6.45A5 5 0 0 0 10 15c2.77 0 5-2.26 5-5.05V3.5a.5.5 0 0 0-1 0v6.45C14 12.2 12.2 14 10 14s-4-1.8-4-4.05zm-1 13c0-.28.22-.5.5-.5h9a.5.5 0 0 1 0 1h-9a.5.5 0 0 1-.5-.5');
  leggTil('strikeout', 'M6.53 4.03A6 6 0 0 1 10 3a6.2 6.2 0 0 1 4.9 2.2.5.5 0 0 1-.8.6A5.2 5.2 0 0 0 10 4c-1.15 0-2.18.35-2.9.85C6.36 5.35 6 5.98 6 6.5c0 .9.43 1.48 1.17 1.93q.54.32 1.25.57H6.23A3 3 0 0 1 5 6.5c0-.98.64-1.86 1.53-2.47M16.5 10a.5.5 0 0 1 0 1h-2.73A3 3 0 0 1 15 13.5c0 1.23-.72 2.12-1.68 2.68-.94.56-2.16.82-3.32.82a7 7 0 0 1-2.9-.48 4.6 4.6 0 0 1-2.02-1.74.5.5 0 0 1 .84-.56c.45.68.96 1.11 1.58 1.38.64.28 1.44.4 2.5.4 1.03 0 2.06-.24 2.82-.68.74-.44 1.18-1.05 1.18-1.82 0-.9-.43-1.48-1.17-1.93q-.54-.32-1.25-.57H3.5a.5.5 0 0 1 0-1z');
  leggTil('superscript', 'M15.58 3c-.46 0-.83.42-.83.86a.5.5 0 0 1-1 0 1.87 1.87 0 0 1 3.42-1.04c.36.55.37 1.27-.04 1.98q-.34.53-.79.86l-.42.3-.06.05-.34.24q-.49.34-.67.75h2.1a.5.5 0 1 1 0 1h-2.7a.5.5 0 0 1-.5-.5c0-1.04.6-1.62 1.17-2.05l.36-.26.06-.04.38-.28q.36-.28.55-.58c.25-.43.19-.73.07-.92a.9.9 0 0 0-.76-.37M12.8 4.22q.15.54.58.86L9.16 10l4.43 5.17a.5.5 0 1 1-.76.66L8.5 10.77l-4.34 5.06a.5.5 0 0 1-.75-.66L7.84 10 3.41 4.83a.5.5 0 1 1 .75-.66L8.5 9.23z');
  leggTil('subscript', 'M13.54 4.12c.2.18.23.5.05.7L9.16 10l4.08 4.77q-.29.43-.42 1.04L8.5 10.77l-4.34 5.06a.5.5 0 1 1-.75-.66L7.84 10 3.41 4.83a.5.5 0 1 1 .75-.66L8.5 9.23l4.33-5.06a.5.5 0 0 1 .7-.05M15.58 12c-.46 0-.83.42-.83.86a.5.5 0 0 1-1 0 1.87 1.87 0 0 1 3.42-1.04c.36.55.37 1.27-.04 1.98q-.34.53-.79.86l-.42.3-.06.05-.34.24q-.49.34-.67.75h2.1a.5.5 0 1 1 0 1h-2.7a.5.5 0 0 1-.5-.5c0-1.04.6-1.62 1.17-2.05l.36-.26.06-.04.38-.28q.36-.27.55-.58c.25-.43.19-.73.07-.92a.9.9 0 0 0-.76-.37');
  leggTil('tegn', 'M6 2c.2 0 .4.13.47.32L8.9 8.57v.02l.18.44-.53 1.4-.46-1.17H3.91l-.94 2.42a.5.5 0 1 1-.94-.36L3.1 8.59v-.02l2.43-6.25A.5.5 0 0 1 6 2M4.3 8.26h3.4L6 3.88zm8.17-2.94a.5.5 0 0 0-.94 0L7.15 17H6.5a.5.5 0 0 0 0 1h2a.5.5 0 0 0 0-1h-.28l1.13-3h5.37l1.15 3h-.37a.5.5 0 1 0 0 1h2a.5.5 0 1 0 0-1h-.56zM14.34 13H9.72l2.29-6.09z');
  leggTil('color', 'M10.46 2.31a.5.5 0 0 0-.92 0l-3 7.5a.5.5 0 1 0 .92.38L8.54 7.5h2.92l1.08 2.69a.5.5 0 1 0 .92-.38zM10 3.85l1.06 2.65H8.94zM4.5 12c-.83 0-1.5.67-1.5 1.5v3c0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5v-3c0-.83-.67-1.5-1.5-1.5zM4 13.5c0-.28.22-.5.5-.5h11c.28 0 .5.22.5.5v3a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5z');
  leggTil('charbackcolor', 'M3.5 2c.28 0 .5.22.5.5v4c0 .28.22.5.5.5h11a.5.5 0 0 0 .5-.5v-4a.5.5 0 0 1 1 0v4c0 .65-.42 1.2-1 1.41V9a2 2 0 0 1-2 2v2.07a2 2 0 0 1-1.1 1.8l-6.18 3.08A.5.5 0 0 1 6 17.5V11a2 2 0 0 1-2-2V7.91c-.58-.2-1-.76-1-1.41v-4c0-.28.22-.5.5-.5M5 8v1a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8zm2 3v5.7l5.45-2.73a1 1 0 0 0 .55-.9V11z');
  leggTil('leftpara', 'M2 4.5c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5m.5 4.5a.5.5 0 0 0 0 1h9a.5.5 0 0 0 0-1z');
  leggTil('rightpara', 'M6 4.5c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m-4 5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5M9.5 14a.5.5 0 0 0 0 1h8a.5.5 0 0 0 0-1z');
  leggTil('centerpara', 'M4 4.5c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m-2 5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5M6.5 14a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1z');
  leggTil('justifypara', 'M2 4.5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5m.5 4.5a.5.5 0 0 0 0 1h15a.5.5 0 0 0 0-1z');
  leggTil('defaultbullet', 'M3 5.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3-1c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m.5 4.5a.5.5 0 0 0 0 1h11a.5.5 0 0 0 0-1zm-2.5.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0m-1-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2');
  leggTil('defaultnumbering', 'M5 1.5a.5.5 0 0 0-.39-.49.5.5 0 0 0-.56.27l-.07.12-.25.35c-.22.28-.54.6-.95.8a.5.5 0 1 0 .44.9q.45-.23.78-.53V5.5a.5.5 0 0 0 1 0zM2.65 7.65a.5.5 0 0 0 .7.7l.05-.04.2-.12C3.76 8.09 4 8 4.3 8q.35 0 .53.15.15.1.16.35a.5.5 0 0 1-.21.44q-.22.17-.62.35l-.14.08c-.32.15-.7.36-1 .7q-.51.51-.53 1.43c0 .28.22.5.5.5h2.5a.5.5 0 0 0 0-1H3.59q.06-.16.17-.27a2.4 2.4 0 0 1 .83-.53c.27-.13.59-.29.84-.5.33-.27.57-.65.57-1.2 0-.5-.22-.9-.57-1.15A2 2 0 0 0 4.33 7h-.01a2.5 2.5 0 0 0-1.66.63zm.01-.02-.01.02s.1-.1.01-.02M4.25 15a.5.5 0 1 0 0 1c.34 0 .53.1.63.18q.14.14.13.3c-.01.2-.19.52-.76.52-.41 0-.63-.1-.72-.17l-.1-.07a.5.5 0 0 0-.88.46v.01l.02.02.1.15q.1.12.3.27c.28.18.7.33 1.28.33 1.03 0 1.73-.67 1.76-1.48.01-.37-.12-.74-.4-1.02.28-.28.41-.65.4-1.02-.03-.8-.73-1.48-1.76-1.48-.59 0-1 .15-1.28.33a1.4 1.4 0 0 0-.4.42l-.01.01v.01a.5.5 0 0 0 .87.48l.1-.08c.1-.07.3-.17.72-.17.57 0 .75.33.76.52q0 .16-.13.3c-.1.08-.29.18-.63.18m-.82-.75.01-.02zM8.5 4a.5.5 0 1 0 0 1h8a.5.5 0 0 0 0-1zm0 5a.5.5 0 1 0 0 1h8a.5.5 0 0 0 0-1zM8 14.5c0-.28.22-.5.5-.5h8a.5.5 0 1 1 0 1h-8a.5.5 0 0 1-.5-.5');
  leggTil('outlinebullet insertindexesentry', 'M6.75 8a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5m.75 2.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0M6.75 14a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5M9 7.5c0-.28.22-.5.5-.5h4a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5m.5 2.5a.5.5 0 0 0 0 1h4a.5.5 0 0 0 0-1zM9 13.5c0-.28.22-.5.5-.5h4a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5M5.75 3h8.5A2.75 2.75 0 0 1 17 5.75v8.5A2.75 2.75 0 0 1 14.25 17h-8.5A2.75 2.75 0 0 1 3 14.25v-8.5A2.75 2.75 0 0 1 5.75 3M4 5.75v8.5c0 .97.78 1.75 1.75 1.75h8.5c.97 0 1.75-.78 1.75-1.75v-8.5C16 4.78 15.22 4 14.25 4h-8.5C4.78 4 4 4.78 4 5.75');
  leggTil('incrementindent', 'M6 4.5c0-.28.22-.5.5-.5h8a.5.5 0 0 1 0 1h-8a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m.5 4.5a.5.5 0 0 0 0 1h6a.5.5 0 0 0 0-1zM2.85 7.73a.5.5 0 1 0-.7.7L3.2 9.5l-1.06 1.06a.5.5 0 1 0 .7.7l1.42-1.4a.5.5 0 0 0 0-.71z');
  leggTil('decrementindent', 'M6 4.5c0-.28.22-.5.5-.5h8a.5.5 0 1 1 0 1h-8a.5.5 0 0 1-.5-.5M3.56 7.73a.5.5 0 0 1 .7.7L3.22 9.5l1.06 1.06a.5.5 0 1 1-.7.7l-1.42-1.4a.5.5 0 0 1 0-.71zM6.5 9a.5.5 0 0 0 0 1h11a.5.5 0 1 0 0-1zM6 14.5c0-.28.22-.5.5-.5h6a.5.5 0 1 1 0 1h-6a.5.5 0 0 1-.5-.5');
  leggTil('linespacing', 'M15 3.7v4.8a.5.5 0 0 0 1 0V3.7l1.15 1.15a.5.5 0 0 0 .7-.7l-2-2a.5.5 0 0 0-.7 0l-2 2a.5.5 0 0 0 .7.7zM2 4.5c0-.28.22-.5.5-.5h6a.5.5 0 0 1 0 1h-6a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h9a.5.5 0 0 1 0 1h-9a.5.5 0 0 1-.5-.5m.5 4.5a.5.5 0 0 0 0 1h6a.5.5 0 0 0 0-1zM15 16.3v-4.8a.5.5 0 0 1 1 0v4.8l1.15-1.15a.5.5 0 0 1 .7.7l-2 2a.5.5 0 0 1-.7 0l-2-2a.5.5 0 0 1 .7-.7z');
  leggTil('controlcodes', 'M13.5 8a2.5 2.5 0 0 0 0 5h.5V8zm.5 6h-.5a3.5 3.5 0 1 1 0-7h4a.5.5 0 0 1 0 1H17v9.5a.5.5 0 0 1-1 0V8h-1v9.5a.5.5 0 0 1-1 0zM2.5 5a.5.5 0 0 0 0 1h15a.5.5 0 0 0 0-1zm6.76 4H2.5a.5.5 0 0 0 0 1h6.53q.05-.52.23-1m.5 4H2.5a.5.5 0 0 0 0 1h8.17a5 5 0 0 1-.91-1');
  leggTil('resetattributes', 'M6 2c.2 0 .4.13.47.32l3.5 8.95a.5.5 0 0 1-.94.37L8.01 9H4l-1.04 2.68a.5.5 0 1 1-.94-.36l3.5-9A.5.5 0 0 1 6 2m0 1.88L4.4 8H7.6zM11.5 2c.28 0 .5.22.5.5v3.52a2.5 2.5 0 0 1 2.26-1.3q1.33 0 2.15 1 .82.99.82 2.64l-.01.42-.05-.05a2.5 2.5 0 0 0-1.15-.65 3 3 0 0 0-.53-1.62q-.54-.7-1.48-.7-.9 0-1.47.72-.44.56-.54 1.37v1.03q.08.64.37 1.12L11 11.37V2.5c0-.28.22-.5.5-.5M9.44 16.47a1.5 1.5 0 0 1 0-2.13l4.9-4.9a1.5 1.5 0 0 1 2.13 0l2.1 2.1a1.5 1.5 0 0 1-.01 2.12L14.22 18h2.53a.5.5 0 1 1 0 1h-4.1a1.5 1.5 0 0 1-1.12-.44zm5.61-6.32-3.6 3.6 2.8 2.8 3.6-3.6a.5.5 0 0 0 0-.7l-2.1-2.1a.5.5 0 0 0-.7 0m-1.5 7.1-2.8-2.8-.6.6a.5.5 0 0 0 0 .7l2.1 2.1c.19.2.5.2.7 0z');
  leggTil('store', 'M12.5 3.5c.28 0 .5.22.5.5v4.9c.53-.56 1.23-.9 2-.9 1.66 0 3 1.57 3 3.5S16.66 15 15 15c-.77 0-1.47-.34-2-.9v.4a.5.5 0 0 1-1 0V4c0-.28.22-.5.5-.5M15 14c.97 0 2-.97 2-2.5S15.97 9 15 9s-2 .97-2 2.5 1.03 2.5 2 2.5M6.96 3.84a.5.5 0 0 0-.94-.02L3.29 11h-.02v.05l-1.24 3.27a.5.5 0 0 0 .94.36L3.98 12h4.76l.92 2.66a.5.5 0 1 0 .95-.32zM4.36 11l2.1-5.54L8.4 11z');
  leggTil('formatcolumns', 'M17 5.5a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 .5-.5m-8 0a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 .5-.5m8 3a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 .5-.5m-8 0a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 .5-.5m8 3a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 .5-.5m-8 0a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 .5-.5m8 3a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 .5-.5m-8 0a.5.5 0 0 0-.5-.5h-5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 .5-.5');
  leggTil('wraptext brytning', 'M2 4.5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5H16a3 3 0 1 1 0 6h-4.3l.65.65a.5.5 0 0 1-.7.7l-1.5-1.5a.5.5 0 0 1 0-.7l1.5-1.5a.5.5 0 0 1 .7.7l-.64.65H16a2 2 0 1 0 0-4H2.5a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0 1-.5-.5');
  leggTil('drawtext', 'M6.5 6a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1zM6 9.5c0-.28.22-.5.5-.5h4a.5.5 0 0 1 0 1h-4a.5.5 0 0 1-.5-.5m.5 2.5a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1zM17 5.5A2.5 2.5 0 0 0 14.5 3h-9A2.5 2.5 0 0 0 3 5.5v9A2.5 2.5 0 0 0 5.5 17h9a2.5 2.5 0 0 0 2.5-2.5zM5.5 4h9c.83 0 1.5.67 1.5 1.5v9c0 .83-.67 1.5-1.5 1.5h-9A1.5 1.5 0 0 1 4 14.5v-9C4 4.67 4.67 4 5.5 4');
  leggTil('backgroundcolor fyll', 'M9 2.5a.5.5 0 0 0-1 0V4q-.31.1-.56.35L2.35 9.44a1.5 1.5 0 0 0 0 2.12L6.7 15.9a1.5 1.5 0 0 0 2.12 0l5.09-5.09a1.5 1.5 0 0 0 0-2.12L9.56 4.35A2 2 0 0 0 9 4zM8 5.2v1.3a.5.5 0 0 0 1 0V5.2l4.19 4.2a.5.5 0 0 1 .08.6H3.2zm-.6 9.99L3.2 11h9.1l-4.2 4.19a.5.5 0 0 1-.7 0m8.62-3.8a.6.6 0 0 0-1.04 0l-1.65 2.83a2.51 2.51 0 1 0 4.34 0zm-1.82 3.34 1.3-2.24 1.3 2.24a1.51 1.51 0 1 1-2.6 0');
  leggTil('strekfarge', 'M3 6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3q-.52.03-1 .23V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9.5a.5.5 0 0 1-1 0zm.4 11.04c.37.18.83.33 1.22.24q.38-.1.94-.34c.88-.37 2-.85 2.86-.5.64.26.59.98.4 1.33-.03.07 0 .16.07.18q.41.1 1.11.09 0-.08.03-.14l.37-1.5q.16-.6.58-1.02l4.83-4.83a1.87 1.87 0 1 1 2.64 2.64l-4.83 4.83a2 2 0 0 1-1.02.58l-1.22.3c-1.12.33-2.8.23-3.31-.18a1.05 1.05 0 0 1-.32-1.24c.04-.08-.02-.18-.1-.17-.5.07-.9.25-1.3.43-.6.25-1.16.5-1.98.4a1.7 1.7 0 0 1-1.33-.82c-.12-.2.15-.4.36-.28');
  leggTil('mergecells', 'M7.35 8.85a.5.5 0 1 0-.7-.7l-1.5 1.5a.5.5 0 0 0 0 .7l1.5 1.5a.5.5 0 0 0 .7-.7l-.64-.65h6.58l-.64.65a.5.5 0 0 0 .7.7l1.5-1.5a.5.5 0 0 0 0-.7l-1.5-1.5a.5.5 0 0 0-.7.7l.64.65H6.71zM6 3a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3zM4 7h12v6H4zm10 9H6a2 2 0 0 1-2-2h12a2 2 0 0 1-2 2m2-10H4c0-1.1.9-2 2-2h8a2 2 0 0 1 2 2');
  leggTil('cell', 'M9.98 13q.14-.18.3-.33l.66-.67H8V8h4v2.94l1-1V8h1.94l.16-.16q.4-.38.86-.6A2 2 0 0 0 15 7H5a2 2 0 0 0-2 2v2c0 1.1.9 2 2 2zM7 8v4H5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zm8.8.55-4.82 4.83a2 2 0 0 0-.58 1.02l-.37 1.5a.9.9 0 0 0 1.08 1.07l1.5-.37q.58-.16 1.01-.58l4.83-4.83a1.87 1.87 0 0 0-2.64-2.64');
  leggTil('insertcell', 'M17 5.5A2.5 2.5 0 0 0 14.5 3h-9A2.5 2.5 0 0 0 3 5.5v9A2.5 2.5 0 0 0 5.5 17h4.1q-.24-.48-.4-1H8v-3h1.2q.16-.52.4-1H8V8h4v1.6q.48-.24 1-.4V8h3v1.2q.52.16 1 .4zm-13 9V13h3v3H5.36A1.5 1.5 0 0 1 4 14.5M12 4v3H8V4zm1 0h1.64A1.5 1.5 0 0 1 16 5.5V7h-3zM7 4v3H4V5.36A1.5 1.5 0 0 1 5.5 4zm0 4v4H4V8zm12 6.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0m-4-2a.5.5 0 0 0-1 0V14h-1.5a.5.5 0 0 0 0 1H14v1.5a.5.5 0 0 0 1 0V15h1.5a.5.5 0 0 0 0-1H15z');
  leggTil('inserttable togglesheetgrid rutenett', 'M17 5.5A2.5 2.5 0 0 0 14.5 3h-9A2.5 2.5 0 0 0 3 5.5v9A2.5 2.5 0 0 0 5.5 17h9a2.5 2.5 0 0 0 2.5-2.5zm-13 9V13h3v3H5.36A1.5 1.5 0 0 1 4 14.5m8-1.5v3H8v-3zm2.5 3H13v-3h3v1.64A1.5 1.5 0 0 1 14.5 16M12 8v4H8V8zm1 0h3v4h-3zm-1-4v3H8V4zm1 0h1.64A1.5 1.5 0 0 1 16 5.5V7h-3zM7 4v3H4V5.36A1.5 1.5 0 0 1 5.5 4zm0 4v4H4V8z');
  leggTil('setborderstyle', 'M3 6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zm3-2a2 2 0 0 0-2 2v3.5h5.5V4zm4.5 0v5.5H16V6a2 2 0 0 0-2-2zm5.5 6.5h-5.5V16H14a2 2 0 0 0 2-2zM9.5 16v-5.5H4V14c0 1.1.9 2 2 2z');
  leggTil('insertrowsbefore', 'M3.5 16a.5.5 0 0 0 0 1h13a.5.5 0 0 0 0-1zm0-13a.5.5 0 0 0 0 1h13a.5.5 0 0 0 0-1zM3 11c0 1.1.9 2 2 2h10a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2zm9 1H8V8h4zM5 8h2v4H5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1m8 4V8h2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1z');
  leggTil('insertcolumnsbefore', 'M4 3.5a.5.5 0 0 0-1 0v13a.5.5 0 0 0 1 0zm13 0a.5.5 0 0 0-1 0v13a.5.5 0 0 0 1 0zM9 3a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-1 9V8h4v4zm4-7v2H8V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1m-4 8h4v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z');
  leggTil('deleterows', 'M16.5 2c.28 0 .5.22.5.5V4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V2.5a.5.5 0 0 1 1 0V4a1 1 0 0 0 1 1h2V2.5a.5.5 0 0 1 1 0V5h4V2.5a.5.5 0 0 1 1 0V5h2a1 1 0 0 0 1-1V2.5c0-.28.22-.5.5-.5m0 16a.5.5 0 0 0 .5-.5V16a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v1.5a.5.5 0 0 0 1 0V16a1 1 0 0 1 1-1h2v2.5a.5.5 0 0 0 1 0V15h4v2.5a.5.5 0 0 0 1 0V15h2a1 1 0 0 1 1 1v1.5c0 .28.22.5.5.5m1-7.5a.5.5 0 0 0 0-1h-4.89a5 5 0 0 1-.48.5l.14.13q.19.18.35.37zm-15-1h4.89l.34.35.14.14-.14.14q-.19.18-.35.37H2.5a.5.5 0 0 1 0-1m9.35 2.35a.5.5 0 0 0 0-.7L10.71 10l1.14-1.15a.5.5 0 0 0-.7-.7L10 9.29 8.85 8.15a.5.5 0 1 0-.7.7L9.29 10l-1.14 1.15a.5.5 0 0 0 .7.7L10 10.71l1.15 1.14c.2.2.5.2.7 0');
  leggTil('deletecolumns', 'M10.5 2.5a.5.5 0 0 0-1 0v4.88q.19.15.36.34l.14.15.14-.15q.17-.19.36-.34zm-1 15v-4.89q.19-.16.36-.35l.14-.14.14.14q.17.18.36.35v4.89a.5.5 0 0 1-1 0M2 3.5c0-.28.22-.5.5-.5H4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H2.5a.5.5 0 0 1 0-1H4a1 1 0 0 0 1-1v-2H2.5a.5.5 0 0 1 0-1H5V8H2.5a.5.5 0 0 1 0-1H5V5a1 1 0 0 0-1-1H2.5a.5.5 0 0 1-.5-.5m16 0a.5.5 0 0 0-.5-.5H16a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h1.5a.5.5 0 0 0 0-1H16a1 1 0 0 1-1-1v-2h2.5a.5.5 0 0 0 0-1H15V8h2.5a.5.5 0 0 0 0-1H15V5a1 1 0 0 1 1-1h1.5a.5.5 0 0 0 .5-.5m-6.15 4.65a.5.5 0 0 0-.7 0L10 9.29 8.85 8.15a.5.5 0 1 0-.7.7L9.29 10l-1.14 1.15a.5.5 0 0 0 .7.7L10 10.71l1.15 1.14a.5.5 0 0 0 .7-.7L10.71 10l1.14-1.15a.5.5 0 0 0 0-.7');
  leggTil('freezepanes', 'M14.5 17a2.5 2.5 0 0 0 2.5-2.5v-9A2.5 2.5 0 0 0 14.5 3h-9A2.5 2.5 0 0 0 3 5.5v9A2.5 2.5 0 0 0 5.5 17zM4 12V8h3v4zm12-5H4V5.36A1.5 1.5 0 0 1 5.5 4h9.14A1.5 1.5 0 0 1 16 5.5zM8 8h4v4H8zm-4 6.5V13h3v3H5.36A1.5 1.5 0 0 1 4 14.5m8-1.5v3H8v-3zm4-5v4h-3V8zm0 5v1.64A1.5 1.5 0 0 1 14.5 16H13v-3z');
  leggTil('datapilotrun', 'M16.22 10.08a.5.5 0 0 1 .63.07l2 2a.5.5 0 1 1-.7.7L17 11.71V14a3 3 0 0 1-3 3h-2.3l1.15 1.15a.5.5 0 1 1-.7.7l-2-2a.5.5 0 0 1 0-.7l2-2a.5.5 0 1 1 .7.7L11.71 16H14a2 2 0 0 0 2-2v-2.3l-1.15 1.15a.5.5 0 1 1-.7-.7l2-2zM14 3a3 3 0 0 1 3 3v3.09a1.5 1.5 0 0 0-1 0V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8c0 1.1.9 2 2 2h3.09a1.5 1.5 0 0 0 0 1H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM7 9a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zm0-4a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm7 0a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z');
  leggTil('tabellstil', 'M14.5 3A2.5 2.5 0 0 1 17 5.5v4.1q-.48-.24-1-.4V8h-3v1.2q-.52.16-1 .4V8H8v4h1.6q-.24.48-.4 1H8v3h1.2q.16.52.4 1H5.5A2.5 2.5 0 0 1 3 14.5v-9A2.5 2.5 0 0 1 5.5 3zM4 13v1.5c0 .78.6 1.42 1.36 1.5H7v-3zm4-6h4V4H8zm6.5-3H13v3h3V5.5c0-.78-.6-1.42-1.36-1.5zM4 5.5V7h3V4H5.5c-.78 0-1.42.6-1.5 1.36zM7 12V8H4v4zm5.06-.56a2 2 0 0 1-1.43 2.48l-.46.12a5 5 0 0 0 .01 1.01l.35.09A2 2 0 0 1 12 17.66l-.13.42q.39.3.84.52l.32-.35a2 2 0 0 1 2.91 0l.34.36q.45-.2.82-.5l-.16-.55a2 2 0 0 1 1.44-2.48l.46-.12a5 5 0 0 0-.01-1.01l-.35-.09A2 2 0 0 1 17 11.34l.13-.42q-.39-.3-.84-.52l-.32.35a2 2 0 0 1-2.91 0l-.34-.36q-.45.2-.82.5zm2.44 4.06a1 1 0 1 1 0-2 1 1 0 0 1 0 2');
  leggTil('alignup', 'M2 3.5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5M11 7c0-1.1.9-2 2-2h1a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2zm2-1a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1zM6 5a2 2 0 0 0-2 2v8c0 1.1.9 2 2 2h1a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zM5 7a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z');
  leggTil('aligndown', 'M2 16.5c0 .28.22.5.5.5h15a.5.5 0 0 0 0-1h-15a.5.5 0 0 0-.5.5m9-3.5c0 1.1.9 2 2 2h1a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-1a2 2 0 0 0-2 2zm2 1a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1zm-7 1a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2zm-1-2a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1z');
  leggTil('alignvcenter', 'M10.5 18a.5.5 0 0 1-.5-.5V16H8a2 2 0 0 1-2-2v-1c0-1.1.9-2 2-2h2V9H6a2 2 0 0 1-2-2V6c0-1.1.9-2 2-2h4V2.5a.5.5 0 0 1 1 0V4h4a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2h-4v2h2a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2h-2v1.5a.5.5 0 0 1-.5.5M6 5a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zm2 7a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1v-1a1 1 0 0 0-1-1z');
  leggTil('autosum', 'M4.04 3.8a.5.5 0 0 1 .46-.3h11a.5.5 0 1 1 0 1H5.67l4.56 4.73a.5.5 0 0 1 .02.67l-4.68 5.6h9.93a.5.5 0 1 1 0 1h-11a.5.5 0 0 1-.38-.82L9.2 9.6 4.14 4.35a.5.5 0 0 1-.1-.55');
  leggTil('functiondialog insertobjectstarmath', 'M9.68 3.09q-.26-.06-.7 0-.76.14-1.12.68-.39.57-.46 1.45c0 .2-.04.87-.09 1.78H9.5a.5.5 0 0 1 0 1H7.26c-.13 2.25-.3 5.15-.36 5.94v.07c-.05.57-.11 1.25-.31 1.88-.21.67-.6 1.3-1.33 1.74-1.02.63-2.13.34-2.98-.08a.5.5 0 1 1 .44-.9c.75.38 1.44.49 2.02.13v-.01c.47-.27.73-.68.9-1.18.16-.52.2-1.1.26-1.7v-.03c.06-.8.23-3.64.36-5.86H4.5a.5.5 0 1 1 0-1h1.81l.1-1.84c.05-.7.24-1.4.63-1.96.4-.57 1-.97 1.78-1.1q.59-.08 1.05.01.47.1.89.36a.5.5 0 0 1-.52.86q-.32-.19-.56-.24m7.17 6.06c.2.2.2.5 0 .7l-3.22 3.22 1.4 2.47.04.07q.09.18.15.25.07.12.25.22c.21.03.28-.01.3-.03l.13-.13.1-.14.1-.13a.5.5 0 0 1 .8.6l-.06.08c-.11.16-.28.39-.5.54q-.46.32-1.14.17l-.12-.04q-.43-.21-.67-.56-.12-.16-.2-.33l-.05-.08-.19-.32-1.07-1.9-3.05 3.04a.5.5 0 0 1-.7-.7l3.24-3.25-1.47-2.57a1 1 0 0 0-.32-.32q-.09-.03-.21.04-.18.12-.39.4a.5.5 0 1 1-.8-.6c.16-.2.38-.47.66-.65a1.2 1.2 0 0 1 1.16-.1c.3.16.53.4.7.63q.26.36.42.68l.99 1.76 3.02-3.02c.2-.2.5-.2.7 0');
  leggTil('calculate', 'M8 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0m0 3a1 1 0 1 1-2 0 1 1 0 0 1 2 0m5-2a1 1 0 1 0 0-2 1 1 0 0 0 0 2m1 2a1 1 0 1 1-2 0 1 1 0 0 1 2 0m-4-2a1 1 0 1 0 0-2 1 1 0 0 0 0 2m1 2a1 1 0 1 1-2 0 1 1 0 0 1 2 0M7.5 4C6.67 4 6 4.67 6 5.5v1C6 7.33 6.67 8 7.5 8h5c.83 0 1.5-.67 1.5-1.5v-1c0-.83-.67-1.5-1.5-1.5zM7 5.5c0-.28.22-.5.5-.5h5c.28 0 .5.22.5.5v1a.5.5 0 0 1-.5.5h-5a.5.5 0 0 1-.5-.5zm9 10a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 4 15.5v-11A2.5 2.5 0 0 1 6.5 2h7A2.5 2.5 0 0 1 16 4.5zm-1-11c0-.83-.67-1.5-1.5-1.5h-7C5.67 3 5 3.67 5 4.5v11c0 .83.67 1.5 1.5 1.5h7c.83 0 1.5-.67 1.5-1.5z');
  leggTil('pagenumberwizard', 'M8.99 2.6a.5.5 0 0 0-.98-.2L7.09 7H3.5a.5.5 0 1 0 0 1h3.39l-.8 4H2.5a.5.5 0 0 0 0 1h3.4L5 17.4a.5.5 0 1 0 .98.2l.92-4.6h5l-.9 4.4a.5.5 0 0 0 .98.2l.95-4.6h3.56a.5.5 0 0 0 0-1h-3.36l.82-4h3.54a.5.5 0 1 0 0-1h-3.33l.9-4.39a.5.5 0 1 0-.98-.2l-.95 4.6H8.11zM7.91 8h5.03l-.82 4h-5z');
  leggTil('valuta', 'M5.5 2a.5.5 0 0 0-.5.5v.54c-1.7.24-3 1.7-3 3.46v.13c0 1.43.84 2.73 2.14 3.31l.86.38v5.62a2.5 2.5 0 0 1-2-2.45v-.99a.5.5 0 1 0-1 0v.99a3.5 3.5 0 0 0 3 3.46v.55a.5.5 0 0 0 1 0v-.55c1.7-.24 3-1.7 3-3.46v-.12c0-1.43-.84-2.72-2.14-3.3L6 9.66V4.06A2.5 2.5 0 0 1 8 6.5v1a.5.5 0 0 0 1 0v-1a3.5 3.5 0 0 0-3-3.46V2.5a.5.5 0 0 0-.5-.5M3 6.5c0-1.2.86-2.22 2-2.45v5.18l-.45-.2A2.6 2.6 0 0 1 3 6.63zm3 9.44v-5.17l.45.2A2.6 2.6 0 0 1 8 13.37v.12a2.5 2.5 0 0 1-2 2.45M12 10q0-.52.06-1h1.44a.5.5 0 1 0 0-1h-1.26q.33-1.34 1.01-2.3C14.02 4.6 15.03 4 16.1 4c.39 0 .81.11 1.12.31a.5.5 0 1 0 .55-.84A3 3 0 0 0 16.1 3c-1.48 0-2.76.85-3.66 2.12-.57.8-1 1.79-1.23 2.88h-.71a.5.5 0 1 0 0 1h.55a10 10 0 0 0-.05 1h-.5a.5.5 0 0 0 0 1h.55c.16 1.5.65 2.84 1.39 3.88A4.6 4.6 0 0 0 16.1 17c.54 0 1.17-.13 1.68-.48a.5.5 0 0 0-.56-.82c-.3.2-.72.3-1.12.3-1.07 0-2.08-.6-2.85-1.7a7 7 0 0 1-1.2-3.3h1.45a.5.5 0 0 0 0-1z');
  leggTil('numberformatpercent', 'M14.66 3.09a.5.5 0 0 1 .14.69l-8.77 13a.5.5 0 1 1-.83-.56l8.77-13a.5.5 0 0 1 .7-.13M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4M3 6a3 3 0 1 1 6 0 3 3 0 0 1-6 0m9 8a2 2 0 1 1 4 0 2 2 0 0 1-4 0m2-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6');
  leggTil('datafilterautofilter datafilterstandardfilter', 'M7.5 13h5a.5.5 0 0 1 .09 1H7.5a.5.5 0 0 1-.09-1zh5zm-2-4h9a.5.5 0 0 1 .09 1H5.5a.5.5 0 0 1-.09-1zh9zm-2-4h13a.5.5 0 0 1 .09 1H3.5a.5.5 0 0 1-.09-1zh13z');
  leggTil('sortascending', 'M6.47 2.32a.5.5 0 0 0-.94 0l-2.75 7a.5.5 0 0 0 .94.36L4.38 8h3.24l.66 1.68a.5.5 0 0 0 .94-.36zM6 3.87 7.23 7H4.77zM4 11a.5.5 0 0 0 0 1h3.07l-3.49 5.22A.5.5 0 0 0 4 18h4a.5.5 0 0 0 0-1H4.93l3.49-5.22A.5.5 0 0 0 8 11zm10.5-9c.28 0 .5.22.5.5v13.8l2.15-2.15a.5.5 0 0 1 .7.7l-3 3a.5.5 0 0 1-.7 0l-3-3a.5.5 0 0 1 .7-.7L14 16.29V2.5c0-.28.22-.5.5-.5');
  leggTil('sortdescending', 'M4 2a.5.5 0 0 0 0 1h3.07L3.58 8.22A.5.5 0 0 0 4 9h4a.5.5 0 1 0 0-1H4.93l3.49-5.22A.5.5 0 0 0 8 2zm2.47 8.32a.5.5 0 0 0-.94 0l-2.75 7a.5.5 0 1 0 .94.36L4.38 16h3.24l.66 1.68a.5.5 0 0 0 .94-.36zM6 11.87 7.23 15H4.77zM14.5 2c.28 0 .5.22.5.5v13.8l2.15-2.15a.5.5 0 0 1 .7.7l-3 3a.5.5 0 0 1-.7 0l-3-3a.5.5 0 0 1 .7-.7L14 16.29V2.5c0-.28.22-.5.5-.5');
  leggTil('validation accepttrackedchange', 'M10 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16m0 1a7 7 0 1 0 0 14 7 7 0 0 0 0-14m3.36 4.65c.17.17.2.44.06.63l-.06.07-4 4a.5.5 0 0 1-.64.07l-.07-.06-2-2a.5.5 0 0 1 .63-.77l.07.06L9 11.3l3.65-3.65c.2-.2.51-.2.7 0');
  leggTil('rejecttrackedchange', 'M10 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16m0 1a7 7 0 1 0 0 14 7 7 0 0 0 0-14M7.8 7.11l.08.06L10 9.3l2.12-2.12a.5.5 0 0 1 .64-.06l.07.06c.17.18.2.44.06.64l-.06.07L10.7 10l2.12 2.12c.17.17.2.44.06.64l-.06.07a.5.5 0 0 1-.64.06l-.07-.06L10 10.7l-2.12 2.12a.5.5 0 0 1-.64.06l-.07-.06a.5.5 0 0 1-.06-.64l.06-.07L9.3 10 7.17 7.88a.5.5 0 0 1-.06-.64l.06-.07a.5.5 0 0 1 .64-.06');
  leggTil('protect', 'M10 1a4 4 0 0 1 4 4v2.05a2.5 2.5 0 0 1 2 2.45v6a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 4 15.5v-6c0-1.2.86-2.22 2-2.45V5a4 4 0 0 1 4-4M6.5 8C5.67 8 5 8.67 5 9.5v6c0 .83.67 1.5 1.5 1.5h7c.83 0 1.5-.67 1.5-1.5v-6c0-.83-.67-1.5-1.5-1.5zm3.5 3.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2M10 2a3 3 0 0 0-3 3v2h6V5a3 3 0 0 0-3-3');
  leggTil('insertobjectchart', 'M16.52 9c.26 0 .48-.2.48-.46V8.5A6.5 6.5 0 0 0 10.5 2h-.04a.47.47 0 0 0-.46.48V8.5c0 .28.22.5.5.5zM11 3.02A5.5 5.5 0 0 1 15.98 8H11zM8 9V5.1A5 5 0 0 0 9 15v1a6 6 0 0 1-.5-11.98c.28-.02.5.2.5.48V9a1 1 0 0 0 1 1h4.5c.28 0 .5.22.48.5l-.06.5H10a2 2 0 0 1-2-2m9 1a1 1 0 0 0-1 1v7a1 1 0 1 0 2 0v-7a1 1 0 0 0-1-1m-3 2a1 1 0 0 0-1 1v5a1 1 0 1 0 2 0v-5a1 1 0 0 0-1-1m-4 3a1 1 0 1 1 2 0v3a1 1 0 1 1-2 0z');
  leggTil('insertsparkline akser', 'M15.5 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M13 5.5a2.5 2.5 0 1 1 1.56 2.32l-1.29 1.92A2.5 2.5 0 0 1 11.5 14a2.5 2.5 0 0 1-2.05-1.08L6.95 14A2.5 2.5 0 0 1 4.5 17a2.5 2.5 0 1 1 2.05-3.92L9.05 12A2.5 2.5 0 0 1 11.5 9q.5 0 .94.18l1.29-1.92A2.5 2.5 0 0 1 13 5.5m-3 6a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0m-7 3a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0');
  leggTil('insertgraphic', 'M14 7.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m-1 0a.5.5 0 1 0-1 0 .5.5 0 0 0 1 0M3 6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zm3-2a2 2 0 0 0-2 2v8q0 .56.28 1.02l4.67-4.59a1.5 1.5 0 0 1 2.1 0l4.67 4.59Q16 14.56 16 14V6a2 2 0 0 0-2-2zm0 12h8a2 2 0 0 0 1.01-.27l-4.66-4.58a.5.5 0 0 0-.7 0l-4.66 4.58A2 2 0 0 0 6 16');
  leggTil('insertcaptiondialog', 'M14 7.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m-1 0a.5.5 0 1 0-1 0 .5.5 0 0 0 1 0M3 6a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3q-.52.03-1 .23V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8q0 .56.28 1.02l4.67-4.59a1.5 1.5 0 0 1 2.1 0l1.75 1.72-.71.7-1.74-1.7a.5.5 0 0 0-.7 0l-4.66 4.57Q5.44 16 6 16h3.47l-.04.15-.21.85H6a3 3 0 0 1-3-3zm7.98 9.38 4.83-4.83a1.87 1.87 0 1 1 2.64 2.64l-4.83 4.83a2 2 0 0 1-1.02.58l-1.5.37a.9.9 0 0 1-1.07-1.08l.37-1.5q.16-.58.58-1.01');
  leggTil('figur', 'M7.5 3a4.5 4.5 0 0 0-.5 8.97v1A5.5 5.5 0 1 1 12.98 7h-1A4.5 4.5 0 0 0 7.5 3m3 5A2.5 2.5 0 0 0 8 10.5v5a2.5 2.5 0 0 0 2.5 2.5h5a2.5 2.5 0 0 0 2.5-2.5v-5A2.5 2.5 0 0 0 15.5 8zM9 10.5c0-.83.67-1.5 1.5-1.5h5c.83 0 1.5.67 1.5 1.5v5c0 .83-.67 1.5-1.5 1.5h-5A1.5 1.5 0 0 1 9 15.5z');
  leggTil('beskjær', 'M6 2.5a.5.5 0 0 0-1 0V5H2.5a.5.5 0 0 0 0 1H5v6.5A2.5 2.5 0 0 0 7.5 15H14v2.5a.5.5 0 0 0 1 0V15h2.5a.5.5 0 0 0 0-1h-10A1.5 1.5 0 0 1 6 12.5zm8 5V13h1V7.5A2.5 2.5 0 0 0 12.5 5H7v1h5.5c.83 0 1.5.67 1.5 1.5');
  leggTil('lys', 'M10 2c.28 0 .5.22.5.5v1a.5.5 0 0 1-1 0v-1c0-.28.22-.5.5-.5m0 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8m0-1a3 3 0 1 1 0-6 3 3 0 0 1 0 6m7.5-2.5a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1zM10 16c.28 0 .5.22.5.5v1a.5.5 0 0 1-1 0v-1c0-.28.22-.5.5-.5m-6.5-5.5a.5.5 0 0 0 0-1H2.46a.5.5 0 0 0 0 1zm.65-6.35c.2-.2.5-.2.7 0l1 1a.5.5 0 1 1-.7.7l-1-1a.5.5 0 0 1 0-.7m.7 11.7a.5.5 0 0 1-.7-.7l1-1a.5.5 0 0 1 .7.7zm11-11.7a.5.5 0 0 0-.7 0l-1 1a.5.5 0 0 0 .7.7l1-1a.5.5 0 0 0 0-.7m-.7 11.7a.5.5 0 0 0 .7-.7l-1-1a.5.5 0 0 0-.7.7z');
  leggTil('kontrast', 'M10 3a7 7 0 1 1 0 14zm0-1a8 8 0 1 0 0 16 8 8 0 0 0 0-16');
  leggTil('mørk', 'M15.5 13.5A6.98 6.98 0 0 1 4 14.39c2.83-1.09 4.56-2.42 5.6-4.4 1.04-2 1.33-4.16.75-6.9q1.36.17 2.58.87a7 7 0 0 1 2.55 9.54M5.45 16.92A7.98 7.98 0 1 0 9.88 2.04a.6.6 0 0 0-.61.73c.69 2.82.43 4.88-.55 6.76-.94 1.78-2.55 3.03-5.55 4.1a.6.6 0 0 0-.3.9 8 8 0 0 0 2.59 2.39');
  leggTil('film', 'M5 4a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h5a3 3 0 0 0 3-3v-.32l3.04 2.1c.83.57 1.96-.03 1.96-1.03v-7.5c0-1-1.13-1.6-1.96-1.03L13 7.32V7a3 3 0 0 0-3-3zm8 4.54 3.6-2.5c.17-.1.4.01.4.21v7.5c0 .2-.23.32-.4.2L13 11.46zM3 7c0-1.1.9-2 2-2h5a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z');
  leggTil('presentation', 'M9.13 7.18A.75.75 0 0 0 8 7.83v4.34c0 .57.63.94 1.13.65l4.12-2.39a.5.5 0 0 0 0-.86zM2 10a8 8 0 1 1 16 0 8 8 0 0 1-16 0m8-7a7 7 0 1 0 0 14 7 7 0 0 0 0-14');
  leggTil('insertpage', 'M2 6.75A2.75 2.75 0 0 1 4.75 4h10.5A2.75 2.75 0 0 1 18 6.75v3.5a6 6 0 0 0-1-.65V6.75C17 5.78 16.22 5 15.25 5H4.75C3.78 5 3 5.78 3 6.75v6.5c0 .97.78 1.75 1.75 1.75h4.27q.05.51.19 1H4.75A2.75 2.75 0 0 1 2 13.25zm17 7.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0m-4-2a.5.5 0 0 0-1 0V14h-1.5a.5.5 0 0 0 0 1H14v1.5a.5.5 0 0 0 1 0V15h1.5a.5.5 0 0 0 0-1H15z');
  leggTil('oppsett', 'M5.5 14A1.5 1.5 0 0 1 4 12.5v-5C4 6.67 4.67 6 5.5 6h9c.83 0 1.5.67 1.5 1.5v5c0 .83-.67 1.5-1.5 1.5zm0-7a.5.5 0 0 0-.5.5V9h10V7.5a.5.5 0 0 0-.5-.5zM7 10H5v2.5c0 .28.22.5.5.5H7zm1 3h6.5a.5.5 0 0 0 .5-.5V10H8zM2 6.5A2.5 2.5 0 0 1 4.5 4h11A2.5 2.5 0 0 1 18 6.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 2 13.5zM4.5 5C3.67 5 3 5.67 3 6.5v7c0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5v-7c0-.83-.67-1.5-1.5-1.5z');
  leggTil('dupliser', 'M6 3a4 4 0 0 0-4 4v5c0 1.1.9 2 2 2v-1a1 1 0 0 1-1-1V7a3 3 0 0 1 3-3h7a1 1 0 0 1 1 1h1a2 2 0 0 0-2-2zm1 3a2 2 0 0 0-2 2v7c0 1.1.9 2 2 2h9a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2zM6 8a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z');
  leggTil('pagesetup', 'M2 6.75A2.75 2.75 0 0 1 4.75 4h10.5A2.75 2.75 0 0 1 18 6.75v3.5a6 6 0 0 0-1-.65V6.75C17 5.78 16.22 5 15.25 5H4.75C3.78 5 3 5.78 3 6.75v6.5c0 .97.78 1.75 1.75 1.75h4.27q.05.51.19 1H4.75A2.75 2.75 0 0 1 2 13.25zm10.07 4.7a2 2 0 0 1-1.44 2.47l-.46.12a5 5 0 0 0 .01 1.01l.35.09A2 2 0 0 1 12 17.66l-.13.42q.39.3.84.52l.32-.35a2 2 0 0 1 2.91 0l.34.36q.45-.2.82-.5l-.15-.55a2 2 0 0 1 1.43-2.48l.46-.12a5 5 0 0 0-.01-1.01l-.35-.09A2 2 0 0 1 17 11.34l.13-.42q-.39-.3-.84-.52l-.32.35a2 2 0 0 1-2.91 0l-.34-.36q-.45.2-.82.5zm2.43 4.05a1 1 0 1 1 0-2 1 1 0 0 1 0 2');
  leggTil('overgang', 'M4.75 4A2.75 2.75 0 0 0 2 6.75v6.5A2.75 2.75 0 0 0 4.75 16h10.5A2.75 2.75 0 0 0 18 13.25v-6.5A2.75 2.75 0 0 0 15.25 4zM12 5v10H9V5zm1 10V5h2.25c.97 0 1.75.78 1.75 1.75v6.5c0 .97-.78 1.75-1.75 1.75zm-5 0H6V5h2zM5 5v10h-.25C3.78 15 3 14.22 3 13.25v-6.5C3 5.78 3.78 5 4.75 5z');
  leggTil('maler presentasjon', 'M5 6a1 1 0 0 0-1 1v1.5a1 1 0 0 0 1 1h3.5a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1zm3.5 1v1.5H5V7zM4 11.5a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1V13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm1 0V13h3.5v-1.5zM11.5 6H15a1 1 0 0 1 1 1v1.5a1 1 0 0 1-1 1h-3.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1M15 7h-3.5v1.5H15zm-4.5 4.5a1 1 0 0 1 1-1H15a1 1 0 0 1 1 1V13a1 1 0 0 1-1 1h-3.5a1 1 0 0 1-1-1zm1 0V13H15v-1.5zM2 6c0-1.1.9-2 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zm2-1a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z');
  leggTil('sideoppsett', 'M5.5 7a.5.5 0 0 0 0 1h4a.5.5 0 0 0 0-1zm0 2.5a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1zm-.5 3c0-.28.22-.5.5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0 1-.5-.5M4.5 4A2.5 2.5 0 0 0 2 6.5v7A2.5 2.5 0 0 0 4.5 16h11a2.5 2.5 0 0 0 2.5-2.5v-7A2.5 2.5 0 0 0 15.5 4zM3 6.5C3 5.67 3.67 5 4.5 5h11c.83 0 1.5.67 1.5 1.5v7c0 .83-.67 1.5-1.5 1.5h-11A1.5 1.5 0 0 1 3 13.5z');
  leggTil('varighet', 'M7.5 2a.5.5 0 0 0 0 1h4a.5.5 0 0 0 0-1zm7.66 1.93a.5.5 0 1 0-.71.7l1.41 1.42a.5.5 0 1 0 .71-.7zM9.5 6a.5.5 0 0 0-.5.5v5a.5.5 0 0 0 1 0v-5a.5.5 0 0 0-.5-.5m0 12a7 7 0 1 0 0-14 7 7 0 0 0 0 14m0-1a6 6 0 1 1 0-12 6 6 0 0 1 0 12');
  leggTil('tidslinje', 'M3.5 3C2.67 3 2 3.67 2 4.5v4c0 .83.67 1.5 1.5 1.5h9c.83 0 1.5-.67 1.5-1.5v-4c0-.83-.67-1.5-1.5-1.5zM3 4.5c0-.28.22-.5.5-.5h9c.28 0 .5.22.5.5v4a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5zm.5 6.5c-.83 0-1.5.67-1.5 1.5v4c0 .83.67 1.5 1.5 1.5h9c.83 0 1.5-.67 1.5-1.5v-4c0-.83-.67-1.5-1.5-1.5zM3 12.5c0-.28.22-.5.5-.5h9c.28 0 .5.22.5.5v4a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5zm14-.06a2 2 0 0 1-1-3.88 2 2 0 0 1 1 3.88M16.5 3c.28 0 .5.22.5.5v4.04a3 3 0 0 0-1 0V3.5c0-.28.22-.5.5-.5m0 10.5q-.26 0-.5-.04v4.04a.5.5 0 0 0 1 0v-4.04q-.24.04-.5.04');
  leggTil('tema themedialog', 'M10 2a8 8 0 0 1 3.39 15.25c-1.09.5-2.33.44-3.3-.06a2.9 2.9 0 0 1-1.64-2.73q.04-.68.14-1.24.1-.59.14-1.02.03-.44-.08-.73-.09-.3-.45-.57a1 1 0 0 0-.84-.24q-.43.09-1.02.39c-.73.36-1.77.94-2.97.33-1.1-.56-1.43-1.87-1.22-2.92A8 8 0 0 1 10 2m0 1a7 7 0 0 0-6.87 5.66c-.15.78.13 1.54.69 1.83.68.35 1.25.07 2.08-.34.38-.18.83-.4 1.31-.48.52-.07 1.06.03 1.59.43q.58.44.79 1.02c.14.38.16.77.14 1.14s-.1.75-.15 1.12q-.1.55-.13 1.12c-.03.8.42 1.44 1.1 1.8.7.36 1.62.42 2.41.04A7 7 0 0 0 10 3m2.5 10a1 1 0 1 1 0 2 1 1 0 0 1 0-2m2-2.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2m0-3a1 1 0 1 1 0 2 1 1 0 0 1 0-2m-2-2.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2m-3-.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2');
  leggTil('dato', 'M7 11a1 1 0 1 0 0-2 1 1 0 0 0 0 2m1 2a1 1 0 1 1-2 0 1 1 0 0 1 2 0m2-2a1 1 0 1 0 0-2 1 1 0 0 0 0 2m1 2a1 1 0 1 1-2 0 1 1 0 0 1 2 0m2-2a1 1 0 1 0 0-2 1 1 0 0 0 0 2m4-5.5A2.5 2.5 0 0 0 14.5 3h-9A2.5 2.5 0 0 0 3 5.5v9A2.5 2.5 0 0 0 5.5 17h9a2.5 2.5 0 0 0 2.5-2.5zM4 7h12v7.5c0 .83-.67 1.5-1.5 1.5h-9A1.5 1.5 0 0 1 4 14.5zm1.5-3h9c.83 0 1.5.67 1.5 1.5V6H4v-.5C4 4.67 4.67 4 5.5 4');
  leggTil('hyperlinkdialog', 'M8 6a.5.5 0 0 1 .09 1H6a3 3 0 0 0-.2 6H8a.5.5 0 0 1 .09 1H6a4 4 0 0 1-.22-8H8m6 0a4 4 0 0 1 .22 8H12a.5.5 0 0 1-.09-1H14a3 3 0 0 0 .2-6H12a.5.5 0 0 1-.09-1H14M6 9.5h8a.5.5 0 0 1 .09 1H6a.5.5 0 0 1-.09-1zh8z');
  leggTil('insertbookmark', 'M4 4.5A2.5 2.5 0 0 1 6.5 2h7A2.5 2.5 0 0 1 16 4.5v13a.5.5 0 0 1-.8.4L10 14.12 4.8 17.9a.5.5 0 0 1-.8-.4zM6.5 3C5.67 3 5 3.67 5 4.5v12.02l4.7-3.42a.5.5 0 0 1 .6 0l4.7 3.42V4.5c0-.83-.67-1.5-1.5-1.5z');
  leggTil('thesaurusdialog', 'M10 16c-.46.6-1.18 1-2 1H3.5A1.5 1.5 0 0 1 2 15.5v-11C2 3.67 2.67 3 3.5 3H8c.82 0 1.54.4 2 1 .46-.6 1.18-1 2-1h4.5c.83 0 1.5.67 1.5 1.5v11c0 .83-.67 1.5-1.5 1.5H12a2.5 2.5 0 0 1-2-1M3 4.5v11c0 .28.22.5.5.5H8c.83 0 1.5-.67 1.5-1.5v-9C9.5 4.67 8.83 4 8 4H3.5a.5.5 0 0 0-.5.5m7.5 10c0 .83.67 1.5 1.5 1.5h4.5a.5.5 0 0 0 .5-.5v-11a.5.5 0 0 0-.5-.5H12c-.83 0-1.5.67-1.5 1.5z');
  leggTil('languagemenu', 'M4.08 4.22c.7-.21 1.7-.34 2.84 0 1.01.3 1.56.9 1.83 1.56.26.63.26 1.27.26 1.67v5.05a.5.5 0 0 1-1 0v-.53q-.47.29-1.05.55c-.78.34-1.74.6-2.64.42a3 3 0 0 1-2.25-2.09c-.29-.97-.08-2.1.8-2.84a4.6 4.6 0 0 1 3.21-1c.71.03 1.38.17 1.93.32 0-.37-.03-.79-.18-1.17-.16-.4-.48-.77-1.19-.98a4 4 0 0 0-3.15.37h-.01a.5.5 0 0 1-.57-.82h.01l.02-.02.3-.17q.3-.16.84-.32M6.04 8a3.6 3.6 0 0 0-2.52.77 1.7 1.7 0 0 0-.5 1.79c.2.66.73 1.23 1.5 1.39.6.12 1.33-.04 2.04-.35.58-.26 1.1-.6 1.45-.85V8.37a8 8 0 0 0-1.97-.36m8.43-1.34a.5.5 0 0 0-.94-.34c-.18.5-.37 1.22-.47 1.65q-.74.04-1.53 0a.5.5 0 1 0-.06 1q.7.04 1.36 0-.17.87-.25 1.56a4.7 4.7 0 0 0-2.3 2.3c-.44 1.02-.4 2.17.25 2.85.43.46 1.06.53 1.64.4q.64-.16 1.28-.61l.08.2a.5.5 0 0 0 .93-.36l-.23-.53a6.7 6.7 0 0 0 1.68-3.6c.77.26 1.28.8 1.5 1.38.38 1.04-.04 2.55-2.11 3.47a.5.5 0 1 0 .4.92c2.43-1.08 3.26-3.07 2.64-4.73A3.4 3.4 0 0 0 16 10.17V10a.5.5 0 1 0-1 0v.02q-.64-.02-1.36.13l.23-1.25a21 21 0 0 0 2.24-.41.5.5 0 0 0-.22-.98q-.92.23-1.77.35c.1-.38.23-.85.35-1.2m-3.27 6.57c.23-.52.64-1.06 1.3-1.5q-.01.94.13 1.61.16.71.38 1.2-.58.45-1.06.56c-.39.09-.6 0-.69-.1-.27-.3-.4-.97-.06-1.77m3.73-2.22a6 6 0 0 1-1.15 2.76l-.17-.62a7 7 0 0 1-.09-1.94l.13-.04q.7-.18 1.28-.16');
  leggTil('spellingandgrammardialog', 'M17.5 5a.5.5 0 0 1 0 1h-15a.5.5 0 0 1 0-1zm0 3a.5.5 0 0 1 0 1h-15a.5.5 0 0 1 0-1zM9 14.5q0-.26.02-.5H2.5a.5.5 0 0 0 0 1h6.52zm.6-2.5q.27-.54.66-1H2.5a.5.5 0 0 0 0 1zm4.9-2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9m-1.12 5.77-1-1.23-.06-.06a.5.5 0 0 0-.72.7l1.34 1.64.07.07c.2.16.48.15.67-.02l3.5-3.65.07-.06a.5.5 0 0 0-.75-.66z');
  leggTil('utskrift printlayout', 'M6 2h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4c0-1.1.9-2 2-2m0 1a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1zm7 3.5a.5.5 0 0 1-.41.5H7.5a.5.5 0 0 1-.09-1h5.09c.28 0 .5.22.5.5m0 3.5a.5.5 0 0 1-.41.5H7.5a.5.5 0 0 1-.09-1h5.09c.28 0 .5.22.5.5m0 3.5a.5.5 0 0 1-.41.5H7.5a.5.5 0 0 1-.09-1h5.09c.28 0 .5.22.5.5');
  leggTil('insertpagebreak sideskift insertbreak', 'M16 2.5V6c0 .83-.68 1.5-1.5 1.5H5.49A1.5 1.5 0 0 1 4 6V2.5a.5.5 0 1 1 1 0V6c0 .28.21.5.49.5h9.01A.5.5 0 0 0 15 6V2.5c0-.28.23-.5.5-.5s.5.22.5.5m-13 7a.5.5 0 0 0 0 1h1.2a.5.5 0 0 0 0-1zm3.2 0a.5.5 0 0 0 0 1h1.2a.5.5 0 0 0 0-1zm2.7.5c0-.28.22-.5.5-.5h1.2a.5.5 0 0 1 0 1H9.4a.5.5 0 0 1-.5-.5m3.7-.5a.5.5 0 0 0 0 1h1.2a.5.5 0 0 0 0-1zm2.7.5c0-.28.22-.5.5-.5H17a.5.5 0 0 1 0 1h-1.2a.5.5 0 0 1-.5-.5m.7 4v3.5a.5.5 0 0 1-.5.5.5.5 0 0 1-.5-.5V14a.5.5 0 0 0-.5-.5H5.49a.5.5 0 0 0-.5.5v3.5a.5.5 0 0 1-.5.5.5.5 0 0 1-.49-.5V14c0-.83.67-1.5 1.49-1.5h9.01c.82 0 1.5.67 1.5 1.5');
  leggTil('insertpageheader headerandfooter', 'M6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM5 4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zm2 0a1 1 0 0 0 0 2h6a1 1 0 1 0 0-2z');
  leggTil('insertpagefooter', 'M6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM5 4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zm2 10a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2z');
  leggTil('insertreferencefield', 'M8.07 12.44a.5.5 0 1 0 1 .15l.08-.59h1.24l-.07.44a.5.5 0 1 0 1 .15l.08-.59h.6a.5.5 0 0 0 0-1h-.46l.22-1.5h.74a.5.5 0 0 0 0-1h-.59l.14-.93a.5.5 0 0 0-1-.14L10.9 8.5H9.66l.14-.93a.5.5 0 0 0-1-.14L8.66 8.5H8a.5.5 0 0 0 0 1h.5L8.28 11H7.5a.5.5 0 1 0 0 1h.64zm2.68-2.94-.22 1.5H9.3l.22-1.5zM6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 1h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1');
  leggTil('pagedialog setdocumentproperties', 'M6 2a2 2 0 0 0-2 2v4.2q.49-.13 1-.18V4a1 1 0 0 1 1-1h4v3.5c0 .83.67 1.5 1.5 1.5H15v8a1 1 0 0 1-1 1H9.74q-.47.57-1.08 1H14a2 2 0 0 0 2-2V7.41c0-.4-.16-.78-.44-1.06l-3.91-3.91A1.5 1.5 0 0 0 10.59 2zm8.8 5h-3.3a.5.5 0 0 1-.5-.5V3.2zM3.05 10.44a2 2 0 0 1-1.43 2.48l-.46.12a5 5 0 0 0 .01 1.01l.35.09A2 2 0 0 1 3 16.66l-.13.42q.39.3.84.52l.32-.35a2 2 0 0 1 2.91 0l.34.36q.45-.2.82-.5l-.16-.55a2 2 0 0 1 1.44-2.48l.46-.12a5 5 0 0 0-.01-1.01l-.35-.09A2 2 0 0 1 8 10.34l.13-.42q-.39-.3-.84-.52l-.32.35a2 2 0 0 1-2.91 0l-.34-.36q-.45.2-.82.5zM5.5 14.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2');
  leggTil('orientation', 'M18 14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6c0-1.1.9-2 2-2h8.59q.62.01 1.06.44l3.91 3.91c.28.28.44.67.44 1.06zm-2 1a1 1 0 0 0 1-1v-4h-3.5A1.5 1.5 0 0 1 12 8.5V5H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1zm-3-9.8v3.3c0 .28.22.5.5.5h3.3z');
  leggTil('pagesize', 'M6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zM5 4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zm2.5 1a.5.5 0 0 0-.5.5v1a.5.5 0 0 1-1 0v-1C6 4.67 6.67 4 7.5 4h1a.5.5 0 0 1 0 1zm0 10a.5.5 0 0 1-.5-.5v-1a.5.5 0 0 0-1 0v1c0 .83.67 1.5 1.5 1.5h1a.5.5 0 0 0 0-1zM13 5.5a.5.5 0 0 0-.5-.5h-1a.5.5 0 0 1 0-1h1c.83 0 1.5.67 1.5 1.5v1a.5.5 0 0 1-1 0zm-.5 9.5a.5.5 0 0 0 .5-.5v-1a.5.5 0 0 1 1 0v1c0 .83-.67 1.5-1.5 1.5h-1a.5.5 0 0 1 0-1z');
  leggTil('pagemargin', 'M7.07 9.44a.5.5 0 0 0 1 .15L8.14 9h1.24l-.07.44a.5.5 0 0 0 1 .15L10.4 9h.6a.5.5 0 0 0 0-1h-.46l.22-1.5h.74a.5.5 0 0 0 0-1h-.59l.14-.93a.5.5 0 0 0-1-.14L9.9 5.5H8.66l.14-.93a.5.5 0 0 0-1-.14L7.66 5.5H7a.5.5 0 0 0 0 1h.5L7.28 8H6.5a.5.5 0 0 0 0 1h.64zM9.75 6.5 9.53 8H8.3l.22-1.5zM6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 1h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1');
  leggTil('comparedocuments', 'M6 4c0-1.1.9-2 2-2h3.59q.62.01 1.06.44l3.91 3.91c.28.28.44.67.44 1.06V14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zm2-1a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V8h-3.5A1.5 1.5 0 0 1 11 6.5V3zm4 .2v3.3c0 .28.22.5.5.5h3.3zM4 5a1 1 0 0 1 1-1v10a3 3 0 0 0 3 3h7a1 1 0 0 1-1 1H7.94A3.94 3.94 0 0 1 4 14.06z');
  leggTil('wordcountdialog', 'M6.5 10a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1zm0 2a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1zm0 2a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1zM4 4c0-1.1.9-2 2-2h4.59q.62.01 1.06.44l3.91 3.91c.28.28.44.67.44 1.06V16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm2-1a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8h-3.5A1.5 1.5 0 0 1 10 6.5V3zm5.5 4h3.3L11 3.2v3.3c0 .28.22.5.5.5');
  leggTil('insertmultiindex disposisjon', 'M6 10.5a.5.5 0 1 1 1 0 .5.5 0 0 1-1 0m.5 1.5a.5.5 0 1 0 0 1 .5.5 0 0 0 0-1M6 14.5a.5.5 0 1 1 1 0 .5.5 0 0 1-1 0M8.5 10a.5.5 0 0 0 0 1h5a.5.5 0 0 0 0-1zM8 12.5c0-.28.22-.5.5-.5h5a.5.5 0 0 1 0 1h-5a.5.5 0 0 1-.5-.5m.5 1.5a.5.5 0 0 0 0 1h5a.5.5 0 0 0 0-1zM6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V7.41c0-.4-.16-.78-.44-1.06l-3.91-3.91A1.5 1.5 0 0 0 10.59 2zM5 4a1 1 0 0 1 1-1h4v3.5c0 .83.67 1.5 1.5 1.5H15v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zm9.8 3h-3.3a.5.5 0 0 1-.5-.5V3.2z');
  leggTil('navigator', 'M6 10.5C6 9.67 6.67 9 7.5 9h5c.83 0 1.5.67 1.5 1.5v4c0 .83-.67 1.5-1.5 1.5h-5A1.5 1.5 0 0 1 6 14.5zM8 15v-2H7v1.5c0 .28.22.5.5.5zm1-3h4v-1.5a.5.5 0 0 0-.5-.5H9zm0 3h3.5a.5.5 0 0 0 .5-.5V13H9zm-1.5-5a.5.5 0 0 0-.5.5V12h1v-2zM6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V7.41c0-.4-.16-.78-.44-1.06l-3.91-3.91A1.5 1.5 0 0 0 10.59 2zM5 4a1 1 0 0 1 1-1h4v3.5c0 .83.67 1.5 1.5 1.5H15v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zm9.8 3h-3.3a.5.5 0 0 1-.5-.5V3.2z');
  leggTil('notater', 'M14 3a3 3 0 0 1 3 2.82v4.56a2 2 0 0 1-.47 1.28l-.12.13-4.62 4.62a2 2 0 0 1-1.24.58l-.17.01H6a3 3 0 0 1-3-2.82V6a3 3 0 0 1 2.82-3H14m0 1H6a2 2 0 0 0-2 1.85V14a2 2 0 0 0 1.85 2H10v-3a3 3 0 0 1 2.82-3H16V6a2 2 0 0 0-1.85-2zm1.78 7H13a2 2 0 0 0-2 1.85v2.93l.09-.07 4.62-4.62z');
  leggTil('deletecomment', 'M19 5.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0m-3.8 0 1.15-1.15a.5.5 0 0 0-.7-.7L14.5 4.79l-1.15-1.14a.5.5 0 0 0-.7.7l1.14 1.15-1.14 1.15a.5.5 0 0 0 .7.7l1.15-1.14 1.15 1.14a.5.5 0 0 0 .7-.7zm1.8 6.78V10.4q.54-.27 1-.66v2.54a2.6 2.6 0 0 1-2.6 2.56h-4.59L6.8 17.8a1 1 0 0 1-1.4-.2 1 1 0 0 1-.2-.59v-2.17h-.6A2.6 2.6 0 0 1 2 12.28V5.57A2.6 2.6 0 0 1 4.6 3h5q-.24.48-.4 1H4.6C3.7 4 3 4.71 3 5.57v6.7c0 .86.7 1.57 1.6 1.57h1.6V17l4.28-3.16h4.92c.9 0 1.6-.71 1.6-1.56');
  leggTil('showresolvedannotations', 'M19 5.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0m-2.85-1.85L13.5 6.29l-.65-.64a.5.5 0 0 0-.7.7l1 1c.2.2.5.2.7 0l3-3a.5.5 0 0 0-.7-.7m.85 8.63V10.4q.54-.27 1-.66v2.54a2.6 2.6 0 0 1-2.6 2.56h-4.59L6.8 17.8a1 1 0 0 1-1.4-.2 1 1 0 0 1-.2-.59v-2.17h-.6A2.6 2.6 0 0 1 2 12.28V5.57A2.6 2.6 0 0 1 4.6 3h5q-.24.48-.4 1H4.6C3.7 4 3 4.71 3 5.57v6.7c0 .86.7 1.57 1.6 1.57h1.6V17l4.28-3.16h4.92c.9 0 1.6-.71 1.6-1.56');
  leggTil('oppdater', 'M11.41 3.64a.5.5 0 0 0 0-.71L9.3.8a.5.5 0 0 0-.7.7l1 1a7.5 7.5 0 0 0-4.08 13.5.5.5 0 0 0 .6-.8A6.5 6.5 0 0 1 10.14 3.5L8.59 5.04a.5.5 0 0 0 .7.7zM8.6 16.36a.5.5 0 0 0 0 .71l2.12 2.12a.5.5 0 0 0 .7-.7l-1-1a7.5 7.5 0 0 0 4.07-13.5.5.5 0 1 0-.59.8q.37.28.7.61a6.5 6.5 0 0 1-4.73 11.1l1.55-1.55a.5.5 0 1 0-.7-.7z');
  leggTil('prevrecord', 'M9.16 16.87a.5.5 0 1 0 .67-.74L3.67 10.5H17.5a.5.5 0 0 0 0-1H3.67l6.16-5.63a.5.5 0 0 0-.67-.74L2.24 9.44a.75.75 0 0 0 0 1.11z');
  leggTil('nexttrackedchange', 'M10.84 3.13a.5.5 0 0 0-.68.74l6.17 5.63H2.5a.5.5 0 0 0 0 1h13.83l-6.17 5.63a.5.5 0 0 0 .68.74l6.91-6.32a.75.75 0 0 0 0-1.1z');
  leggTil('snu', 'M2.35 7.35 5 4.71V16.5a.5.5 0 0 0 1 0V4.7l2.65 2.65a.5.5 0 0 0 .7-.7l-3.49-3.5A.5.5 0 0 0 5.5 3a.5.5 0 0 0-.39.18L1.65 6.65a.5.5 0 1 0 .7.7m15.3 5.3L15 15.29V3.5a.5.5 0 0 0-1 0v11.8l-2.65-2.65a.5.5 0 0 0-.7.7l3.49 3.5a.5.5 0 0 0 .36.15.5.5 0 0 0 .39-.18l3.46-3.47a.5.5 0 1 0-.7-.7');
  leggTil('lag', 'M4.5 2A2.5 2.5 0 0 0 2 4.5v6A2.5 2.5 0 0 0 4.5 13H6v-1.7l-.7.7h-.8a2 2 0 0 1-.65-.15L6 9.71V9.5q.01-.86.38-1.59l-3.23 3.24A2 2 0 0 1 3 10.5v-.94L9.56 3h.94q.35 0 .65.15L7.9 6.38A3.5 3.5 0 0 1 9.5 6h.2l2.15-2.15q.15.3.15.65v.8l-.7.7H13V4.5A2.5 2.5 0 0 0 10.5 2zM3 4.5C3 3.67 3.67 3 4.5 3h.65L3 5.15zm0 2.06L6.56 3h1.59L3 8.15zM7 9.5A2.5 2.5 0 0 1 9.5 7h6A2.5 2.5 0 0 1 18 9.5v6a2.5 2.5 0 0 1-2.5 2.5h-6A2.5 2.5 0 0 1 7 15.5zM9.5 8C8.67 8 8 8.67 8 9.5v6c0 .83.67 1.5 1.5 1.5h6c.83 0 1.5-.67 1.5-1.5v-6c0-.83-.67-1.5-1.5-1.5z');
  leggTil('group', 'M7 4.5q0 .26-.05.5H10a1 1 0 0 1 1 1v2h-1a2 2 0 0 0-2 2v1H6a1 1 0 0 1-1-1V6.95a3 3 0 0 1-1 0V10c0 1.1.9 2 2 2h2v2c0 1.1.9 2 2 2h3.05a3 3 0 0 1 0-1H10a1 1 0 0 1-1-1v-2h1a2 2 0 0 0 2-2V9h2a1 1 0 0 1 1 1v3.05a3 3 0 0 1 1 0V10a2 2 0 0 0-2-2h-2V6a2 2 0 0 0-2-2H6.95q.05.24.05.5M11 9v1a1 1 0 0 1-1 1H9v-1a1 1 0 0 1 1-1zM6 4.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m11 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m0-11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m-11 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0');
  leggTil('ungroup', 'M7 4.5q0 .26-.05.5H10a1 1 0 0 1 1 1v2h-1a2 2 0 0 0-2 2v1H6a1 1 0 0 1-1-1V6.95a3 3 0 0 1-1 0V10c0 1.1.9 2 2 2h2v2a2 2 0 0 0 1.16 1.81A6 6 0 0 1 9 14v-4a1 1 0 0 1 1-1h4l.15.01a6 6 0 0 1 1.66.15A2 2 0 0 0 14 8h-2V6a2 2 0 0 0-2-2H6.95q.05.24.05.5m-1 0a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m11 0a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m-11 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m13-1a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0m-2.65-1.15a.5.5 0 0 0-.7-.7l-1.15 1.14-1.15-1.14a.5.5 0 0 0-.7.7l1.14 1.15-1.14 1.15a.5.5 0 0 0 .7.7l1.15-1.14 1.15 1.14a.5.5 0 0 0 .7-.7l-1.14-1.15z');
  leggTil('plassering', 'M8.5 3H6a3 3 0 0 0-3 3v.5a.5.5 0 0 0 1 0V6c0-1.1.9-2 2-2h2.5a.5.5 0 0 0 0-1M5.8 15.99A2 2 0 0 1 4 14v-3c0-1.1.9-2 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6zM3 14a3 3 0 0 0 3 3h3a3 3 0 0 0 3-3v-3a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3zm10.5 3a.5.5 0 0 1 0-1h.5a2 2 0 0 0 2-2v-2.5a.5.5 0 0 1 1 0V14a3 3 0 0 1-3 3zM17 8.5a.5.5 0 0 1-1 0V6a2 2 0 0 0-2-2h-2.5a.5.5 0 0 1 0-1H14a3 3 0 0 1 3 3z');
  leggTil('zoom', 'M8.5 5.5c.28 0 .5.22.5.5v2h2a.5.5 0 0 1 0 1H9v2a.5.5 0 0 1-1 0V9H6a.5.5 0 0 1 0-1h2V6c0-.28.22-.5.5-.5m0-3.5a6.5 6.5 0 0 1 4.94 10.73l3.41 3.42a.5.5 0 0 1-.63.76l-.07-.06-3.42-3.41A6.5 6.5 0 1 1 8.5 2m0 1a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11');
  leggTil('zoomminus', 'M11 8a.5.5 0 0 1 0 1H6a.5.5 0 0 1 0-1zM8.5 2a6.5 6.5 0 0 1 4.94 10.73l3.41 3.42a.5.5 0 0 1-.63.76l-.07-.06-3.42-3.41A6.5 6.5 0 1 1 8.5 2m0 1a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11');
  leggTil('ruler', 'M12.5 2c.83 0 1.5.67 1.5 1.5v13c0 .83-.67 1.5-1.5 1.5h-5A1.5 1.5 0 0 1 6 16.5v-13C6 2.67 6.67 2 7.5 2zm-5 1a.5.5 0 0 0-.5.5v1h2.5a.5.5 0 0 1 0 1H7V7h3.5a.5.5 0 0 1 0 1H7v1.5h2.5a.5.5 0 0 1 0 1H7V12h3.5a.5.5 0 0 1 0 1H7v1.5h2.5a.5.5 0 0 1 0 1H7v1c0 .28.22.5.5.5h5a.5.5 0 0 0 .5-.5v-13a.5.5 0 0 0-.5-.5z');
  leggTil('fullscreen fokus', 'M3 5c0-1.1.9-2 2-2h2a.5.5 0 0 1 0 1H5a1 1 0 0 0-1 1v2a.5.5 0 0 1-1 0zm9.5-1.5c0-.28.22-.5.5-.5h2a2 2 0 0 1 2 2v2a.5.5 0 0 1-1 0V5a1 1 0 0 0-1-1h-2a.5.5 0 0 1-.5-.5m-9 9c.28 0 .5.22.5.5v2a1 1 0 0 0 1 1h2a.5.5 0 0 1 0 1H5a2 2 0 0 1-2-2v-2c0-.28.22-.5.5-.5m13 0c.28 0 .5.22.5.5v2a2 2 0 0 1-2 2h-2a.5.5 0 0 1 0-1h2a1 1 0 0 0 1-1v-2c0-.28.22-.5.5-.5');
  leggTil('browseview web', 'M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16m0-15c.66 0 1.4.59 2.02 1.9q.33.71.56 1.6H7.42q.23-.89.56-1.6C8.59 3.6 9.34 3 10 3M7.07 4.49q-.4.9-.68 2.01H3.94A7 7 0 0 1 7.7 3.38q-.36.5-.64 1.1M6.2 7.5a16 16 0 0 0 0 5H3.46a7 7 0 0 1 0-5zm.2 6q.26 1.12.68 2.01.28.61.64 1.1a7 7 0 0 1-3.77-3.11zm1.03 0h5.16a9 9 0 0 1-.56 1.6C11.41 16.4 10.66 17 10 17s-1.4-.59-2.02-1.9q-.33-.71-.56-1.6m5.37-1H7.21a15 15 0 0 1 0-5h5.58a15 15 0 0 1 0 5m.82 1h2.45a7 7 0 0 1-3.77 3.12q.36-.5.64-1.1.4-.9.68-2.02m2.93-1h-2.73a16 16 0 0 0 0-5h2.73a7 7 0 0 1 0 5m-4.25-9.12a7 7 0 0 1 3.77 3.12h-2.45a11 11 0 0 0-.68-2.01q-.28-.61-.64-1.1');
  leggTil('panel sidebar', 'M18 6a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3v7a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3zm-6.5-2v11H5a2 2 0 0 1-2-2V6c0-1.1.9-2 2-2zm1 0H15a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-2.5z');
  leggTil('kompakt', 'm10.5 8.83.87 1a.5.5 0 0 0 .76-.66l-1.75-2a.5.5 0 0 0-.76 0l-1.75 2a.5.5 0 0 0 .76.65l.87-1v3.68a.5.5 0 0 0 1 0zM4 16a2 2 0 0 1-2-2V6c0-1.1.9-2 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2zm-1-2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9h-3.83a2 2 0 0 0-.3-.5l-.44-.5H17V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v2h4.57l-.45.5a2 2 0 0 0-.29.5H3z');
  leggTil('bånd', 'm10.5 11.17.87-1a.5.5 0 0 1 .76.66l-1.75 2a.5.5 0 0 1-.76 0l-1.75-2a.5.5 0 1 1 .76-.65l.87 1V7.5a.5.5 0 0 1 1 0zM4 16a2 2 0 0 1-2-2V6c0-1.1.9-2 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2zm-1-2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9h-5.5V8H17V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v2h5.5v1H3z');
  leggTil('utvid', 'M14.95 5a2.5 2.5 0 0 0-4.9 0H2.5a.5.5 0 0 0 0 1h7.55a2.5 2.5 0 0 0 4.9 0h2.55a.5.5 0 0 0 0-1zM12.5 7a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m-2.55 7a2.5 2.5 0 0 0-4.9 0H2.5a.5.5 0 0 0 0 1h2.55a2.5 2.5 0 0 0 4.9 0h7.55a.5.5 0 0 0 0-1zM7.5 16a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3');
  leggTil('selectall', 'M12.33 6.62c.2.19.23.5.05.7l-3.5 4a.5.5 0 0 1-.73.03l-2-2a.5.5 0 1 1 .7-.7l1.63 1.62 3.14-3.6a.5.5 0 0 1 .7-.05M3 6a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zm3-2a2 2 0 0 0-2 2v6c0 1.1.9 2 2 2h6a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm-.25 12A3 3 0 0 0 8 17h4.5a4.5 4.5 0 0 0 4.5-4.5V8a3 3 0 0 0-1-2.23v6.73a3.5 3.5 0 0 1-3.5 3.5H5.75');
  leggTil('charmapcontrol', 'M14.14 7.97c.2.2.51.2.7 0l2.56-2.55a2 2 0 1 0-2.83-2.83l-.07.08-.08-.08a2 2 0 0 0-2.83 2.83zM12.3 4.71a1 1 0 1 1 1.42-1.41l.79.78.5-.5.28-.28a1 1 0 0 1 1.43 0 1 1 0 0 1 0 1.4L14.5 6.92zM2 5.51a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0M5.5 3q-.76.01-1.38.4L7.6 6.89q.4-.6.41-1.38A2.5 2.5 0 0 0 5.5 3M3 5.5a2.5 2.5 0 0 0 3.88 2.08L3.4 4.12q-.4.6-.41 1.38m9.34 7.74A2.5 2.5 0 0 1 16.5 13h-1a.5.5 0 1 0 0 1h2a.5.5 0 0 0 .5-.5v-2a.5.5 0 0 0-1 0v.55a3.5 3.5 0 0 0-5.53.7.5.5 0 0 0 .87.5m-.34 3.7v.55a.5.5 0 0 1-1 0v-2c0-.28.22-.5.5-.5h2a.5.5 0 1 1 0 1h-1a2.5 2.5 0 0 0 4.17-.25.5.5 0 0 1 .86.5 3.5 3.5 0 0 1-5.53.7M5.5 11c.28 0 .5.23.5.5V14h2.5a.5.5 0 1 1 0 1H6v2.5a.5.5 0 0 1-1 0V15H2.5a.5.5 0 1 1 0-1H5v-2.5c0-.27.22-.5.5-.5');
  leggTil('dokument', 'M6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V7.41c0-.4-.16-.78-.44-1.06l-3.91-3.91A1.5 1.5 0 0 0 10.59 2zM5 4a1 1 0 0 1 1-1h4v3.5c0 .83.67 1.5 1.5 1.5H15v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zm9.8 3h-3.3a.5.5 0 0 1-.5-.5V3.2z');
  leggTil('regneark', 'M3 5.5A2.5 2.5 0 0 1 5.5 3h9A2.5 2.5 0 0 1 17 5.5v9a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 3 14.5zm1 5v4c0 .83.67 1.5 1.5 1.5h4v-5.5zm5.5-1V4h-4C4.67 4 4 4.67 4 5.5v4zm1 1V16h4c.83 0 1.5-.67 1.5-1.5v-4zm5.5-1v-4c0-.83-.67-1.5-1.5-1.5h-4v5.5z');
  leggTil('insertfootnote', 'm8.07 15.44.07-.44H7.5a.5.5 0 1 1 0-1h.78l.22-1.5H8a.5.5 0 1 1 0-1h.65l.16-1.07a.5.5 0 0 1 .99.14l-.14.93h1.24l.16-1.07a.5.5 0 0 1 .99.14l-.14.93h.59a.5.5 0 0 1 0 1h-.74l-.22 1.5H12a.5.5 0 0 1 0 1h-.6l-.09.59a.5.5 0 1 1-.99-.15l.07-.44H9.15l-.09.59a.5.5 0 1 1-.99-.15m2.68-2.94H9.51L9.3 14h1.24zM6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 1h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1');
  leggTil('insertendnote', 'M6 2a2 2 0 0 0-2 2v6h1V4a1 1 0 0 1 1-1h4v3.5c0 .83.67 1.5 1.5 1.5H15v8a1 1 0 0 1-1 1h-3v1h3a2 2 0 0 0 2-2V7.41c0-.4-.16-.78-.44-1.06l-3.91-3.91A1.5 1.5 0 0 0 10.59 2zm8.8 5h-3.3a.5.5 0 0 1-.5-.5V3.2zM3.5 11a.5.5 0 0 1 0 1h-1a.5.5 0 0 0-.5.5v5c0 .28.22.5.5.5h1a.5.5 0 0 1 0 1h-1A1.5 1.5 0 0 1 1 17.5v-5c0-.83.67-1.5 1.5-1.5zm4 7a.5.5 0 0 0 0 1h1c.83 0 1.5-.67 1.5-1.5v-5c0-.83-.67-1.5-1.5-1.5h-1a.5.5 0 0 0 0 1h1c.28 0 .5.22.5.5v5a.5.5 0 0 1-.5.5zm-2-4c.27 0 .5.22.5.5v3a.5.5 0 1 1-1 0v-3c0-.28.22-.5.5-.5m0-1a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1');
  leggTil('insertfieldctrl', 'M6 2a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h4.26a6 6 0 0 1-.66-1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v5.02q.51.05 1 .19V4a2 2 0 0 0-2-2zm1 2a1 1 0 0 0 0 2h6a1 1 0 1 0 0-2zm12 10.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0m-4.85 2.35a.5.5 0 0 0 .35.15.5.5 0 0 0 .35-.15l2-2a.5.5 0 0 0-.7-.7L15 15.29V12.5a.5.5 0 0 0-1 0v2.8l-1.15-1.15a.5.5 0 0 0-.7.7z');
  leggTil('conditionalformatmenu', 'M17 5.5A2.5 2.5 0 0 0 14.5 3h-9A2.5 2.5 0 0 0 3 5.5v9A2.5 2.5 0 0 0 5.5 17h6a1.5 1.5 0 0 1-1.41-1H8v-3h2.92l.41-1H8V8h4v2.4l.2-.48c.15-.37.45-.65.8-.8V8h3v1h1zm-13 9V13h3v3H5.36A1.5 1.5 0 0 1 4 14.5M12 7H8V4h4zm1-3h1.64A1.5 1.5 0 0 1 16 5.5V7h-3zM4 7V5.36A1.5 1.5 0 0 1 5.5 4H7v3zm3 1v4H4V8zm5.61 8c.33 0 .56.3.49.62l-.44 1.74c-.12.48.46.83.83.49l4.87-4.55a.75.75 0 0 0-.51-1.3h-.4a.5.5 0 0 1-.48-.66l.56-1.68a.5.5 0 0 0-.47-.66h-3.48a.5.5 0 0 0-.46.3l-2.08 5c-.14.34.1.7.46.7z');
  leggTil('setoutline', 'M3 5.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3-1c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m4.5 4.5a.5.5 0 0 0 0 1h7a.5.5 0 0 0 0-1zm-2.5.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0m-5-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2');
  leggTil('forklaring definename', 'M2.5 5a.5.5 0 0 0 0 1h15a.5.5 0 0 0 0-1zm0 3a.5.5 0 0 0 0 1h15a.5.5 0 0 0 0-1zM2 11.5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5m.5 2.5a.5.5 0 0 0 0 1h10a.5.5 0 0 0 0-1z');
  leggTil('insertsection', 'M6.5 2A2.5 2.5 0 0 0 4 4.5v11A2.5 2.5 0 0 0 6.5 18h7a2.5 2.5 0 0 0 2.5-2.5v-11A2.5 2.5 0 0 0 13.5 2zM5 4.5C5 3.67 5.67 3 6.5 3h7c.83 0 1.5.67 1.5 1.5v11c0 .83-.67 1.5-1.5 1.5h-7A1.5 1.5 0 0 1 5 15.5zM6.75 4a.75.75 0 0 0-.75.75v10.5c0 .41.34.75.75.75h6.5c.41 0 .75-.34.75-.75V4.75a.75.75 0 0 0-.75-.75zM7 15V5h6v10z');
  leggTil('linenumberingdialog', 'M2 4.5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h15a.5.5 0 0 1 0 1h-15a.5.5 0 0 1-.5-.5M7.6 13c-.62 0-1.1.55-1.1 1.14a.5.5 0 0 1-1 0 2.14 2.14 0 0 1 3.91-1.2c.4.63.43 1.45-.05 2.27q-.4.6-.92 1l-.5.37-.07.05-.4.3c-.44.32-.76.64-.9 1.07h2.6a.5.5 0 0 1 0 1H6a.5.5 0 0 1-.5-.5c0-1.2.7-1.87 1.36-2.38l.43-.3.07-.06q.25-.16.46-.34.45-.33.67-.72c.32-.54.25-.95.08-1.21A1.2 1.2 0 0 0 7.6 13m4.48.27a1 1 0 0 0-.29.46.5.5 0 1 1-.96-.28c.08-.26.25-.63.59-.93s.84-.52 1.5-.52c1.34 0 2.1.98 2.1 1.86 0 .36-.06.9-.43 1.36q-.1.13-.24.25a1.7 1.7 0 0 1 .67 1.4q-.01 1.09-.67 1.65c-.42.36-.95.48-1.43.48-.46 0-.9-.08-1.28-.32a2 2 0 0 1-.8-1.12.5.5 0 1 1 .95-.3q.15.46.4.58.22.16.73.16.5 0 .78-.24c.17-.14.32-.4.32-.9a.7.7 0 0 0-.12-.44 1 1 0 0 0-.31-.25c-.3-.14-.68-.17-.94-.17a.5.5 0 1 1 0-1c.7 0 1.01-.22 1.16-.4.16-.21.21-.49.21-.74 0-.32-.3-.86-1.1-.86-.43 0-.69.13-.84.27m-9.06 1.1a5 5 0 0 1-.85.73.5.5 0 1 1-.56-.83 3.5 3.5 0 0 0 1.42-1.88s.11-.39.46-.39c.5 0 .53.5.53.5v6a.5.5 0 0 1-1 0zm13 .13c0-.28.21-.5.5-.5h1a.5.5 0 0 1 0 1h-1a.5.5 0 0 1-.5-.5');
  leggTil('fontworkgalleryfloater', 'M11.62 4.1a1.75 1.75 0 0 0-3.24 0l-3.02 7.46-.03.07-1.2 2.96a1.75 1.75 0 0 0 3.24 1.32L8.14 14h3.72l.77 1.9a1.75 1.75 0 0 0 3.24-1.3l-1.2-2.97-.03-.07zm-1.18 6.4L10 9.41l-.44 1.09zm.26-6.03 3.03 7.48v.03l1.22 2.99a.75.75 0 0 1-1.4.56L12.54 13H7.47l-1.02 2.53a.75.75 0 0 1-1.4-.56l1.21-2.99.02-.03L9.3 4.47a.75.75 0 0 1 1.39 0m1.22 7.03H8.08L10 6.75z');
  leggTil('hyphenate', 'M11.5 15a.5.5 0 0 0 .5-.5v-.4a2.8 2.8 0 0 0 2 .9 3.3 3.3 0 0 0 3-3.5A3.3 3.3 0 0 0 14 8a2.8 2.8 0 0 0-2 .9V4a.5.5 0 0 0-1 0v10.5a.5.5 0 0 0 .5.5M14 9a2.3 2.3 0 0 1 2 2.5 2.3 2.3 0 0 1-2 2.5 2.3 2.3 0 0 1-2-2.5A2.3 2.3 0 0 1 14 9m-9.13 5.88a3.7 3.7 0 0 0 3.13-.8v.42a.5.5 0 0 0 1 0v-4.04a2.5 2.5 0 0 0-1.28-2.4 4 4 0 0 0-1.86-.37q-.83.02-1.58.36a.5.5 0 0 0 .44.9q.56-.25 1.17-.26.72-.04 1.39.26A1.4 1.4 0 0 1 8 10.27a6 6 0 0 0-1.4-.25 4 4 0 0 0-2.37.56 2.36 2.36 0 0 0 .64 4.3m-.1-3.46a3 3 0 0 1 1.78-.4q.75.04 1.45.3v1.47a3.2 3.2 0 0 1-2.87 1.13 1.36 1.36 0 0 1-.35-2.5M19 16v.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 1 16.5V16a.5.5 0 0 1 1 0v.5a.5.5 0 0 0 .5.5h15a.5.5 0 0 0 .5-.5V16a.5.5 0 0 1 1 0');
  leggTil('saveas', 'M15.81 10.55a1.87 1.87 0 1 1 2.64 2.64l-4.82 4.83a2 2 0 0 1-1.03.58l-1.5.37a.9.9 0 0 1-1.07-1.07l.37-1.5q.16-.6.58-1.02zM13.38 3a2 2 0 0 1 1.41.59l1.62 1.62A2 2 0 0 1 17 6.62v2.39q-.52.02-1 .22v-2.6a1 1 0 0 0-.3-.72L14.1 4.3a1 1 0 0 0-.71-.29H13v2.5c0 .83-.67 1.5-1.5 1.5h-4A1.5 1.5 0 0 1 6 6.5V4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1v-4.5c0-.83.67-1.5 1.5-1.5h7q.61.02 1.03.41l-.7.71a.5.5 0 0 0-.33-.12h-7a.5.5 0 0 0-.5.5V16h3.48l-.05.16-.2.84H5a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2zM7 6.5c0 .28.22.5.5.5h4a.5.5 0 0 0 .5-.5V4H7z');
  leggTil('exportas exportpdf', 'M6 2a2 2 0 0 0-2 2v5.2q.49-.13 1-.18V4a1 1 0 0 1 1-1h4v3.5c0 .83.67 1.5 1.5 1.5H15v8a1 1 0 0 1-1 1h-3.6q-.27.54-.66 1H14a2 2 0 0 0 2-2V7.41c0-.4-.16-.78-.44-1.06l-3.91-3.91A1.5 1.5 0 0 0 10.59 2zm8.8 5h-3.3a.5.5 0 0 1-.5-.5V3.2zM5.5 19a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9m.35-2.15a.5.5 0 0 1-.7-.7L6.29 15H3.5a.5.5 0 0 1 0-1h2.8l-1.15-1.15a.5.5 0 0 1 .7-.7l2 2a.5.5 0 0 1 .15.35.5.5 0 0 1-.14.35z');
  leggTil('downloadas', 'M15.5 17a.5.5 0 0 1 .09 1H4.5a.5.5 0 0 1-.09-1H15.5M10 2a.5.5 0 0 1 .5.41V14.3l3.64-3.65a.5.5 0 0 1 .64-.06l.07.06c.17.17.2.44.06.63l-.06.07-4.5 4.5a.5.5 0 0 1-.25.14L10 16a.5.5 0 0 1-.4-.2l-4.46-4.45a.5.5 0 0 1 .64-.76l.07.06 3.65 3.64V2.5c0-.27.22-.5.5-.5');
  leggTil('signature', 'M4 4c0-1.1.9-2 2-2h4.59q.62.01 1.06.44l3.91 3.91.07.08q-.29.17-.53.41L13.94 8H11.5A1.5 1.5 0 0 1 10 6.5V3H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-.94l1-1V16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm7.5 3h3.3L11 3.2v3.3c0 .28.22.5.5.5m4.3.55-4.82 4.83a2 2 0 0 0-.58 1.02l-.37 1.5-.02.1H6.5a.5.5 0 0 0 0 1H11a1 1 0 0 0 .23-.06l1.37-.34q.6-.15 1.02-.58l4.83-4.83a1.87 1.87 0 0 0-2.64-2.64');
  leggTil('renamedocument', 'M11.5 2a.5.5 0 0 1 0 1h-1v14h1a.5.5 0 0 1 0 1h-3a.5.5 0 0 1 0-1h1V3h-1a.5.5 0 0 1 0-1zm-3 3H5a2 2 0 0 0-2 2v6c0 1.1.9 2 2 2h3.5v1H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h3.5zM15 4a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-3.5v-1H15a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.5V4z');
  leggTil('repair', 'M9 6.5a4.5 4.5 0 0 1 6.35-4.1.5.5 0 0 1 .15.8l-2.3 2.3 1.3 1.3 2.3-2.3a.5.5 0 0 1 .8.15A4.5 4.5 0 0 1 13.5 11a5 5 0 0 1-1.1-.14l-6.37 6.45a2.36 2.36 0 0 1-3.37-3.3l6.42-6.65A5 5 0 0 1 9 6.5M13.5 3a3.5 3.5 0 0 0-3.39 4.39.5.5 0 0 1-.12.47L3.38 14.7a1.36 1.36 0 0 0 1.94 1.9l6.57-6.66a.5.5 0 0 1 .51-.12 3.5 3.5 0 0 0 4.53-4.05l-2.08 2.07a.5.5 0 0 1-.7 0l-2-2a.5.5 0 0 1 0-.7l2.07-2.08A4 4 0 0 0 13.5 3');
  leggTil('open', 'M3 5.5v6.6l1.5-2.6A3 3 0 0 1 7.1 8H15v-.5c0-.83-.67-1.5-1.5-1.5h-4a.5.5 0 0 1-.35-.15l-1.71-1.7A.5.5 0 0 0 7.09 4H4.5C3.67 4 3 4.67 3 5.5m1.28 10.48.22.02h9.4a2 2 0 0 0 1.73-1l2.17-3.75A1.5 1.5 0 0 0 16.5 9H7.1a2 2 0 0 0-1.73 1L3.2 13.75a1.5 1.5 0 0 0 1.08 2.23M2 14.46V5.5A2.5 2.5 0 0 1 4.5 3h2.59c.4 0 .78.16 1.06.44L9.7 5h3.79A2.5 2.5 0 0 1 16 7.5V8h.5a2.5 2.5 0 0 1 2.16 3.75L16.5 15.5a3 3 0 0 1-2.6 1.5H4.5a2.5 2.5 0 0 1-1.62-.6A2.5 2.5 0 0 1 2 14.46');
  leggTil('watermark', 'M15 4c.2 0 .4.13.47.32C15.9 5.5 16.74 6 17.5 6a.5.5 0 0 1 0 1c-.96 0-1.88-.5-2.5-1.41A3 3 0 0 1 12.5 7c-.96 0-1.88-.5-2.5-1.41A3 3 0 0 1 7.5 7C6.54 7 5.62 6.5 5 5.59A3 3 0 0 1 2.5 7a.5.5 0 1 1 0-1c.76 0 1.6-.5 2.03-1.67a.5.5 0 0 1 .94 0C5.9 5.5 6.74 6 7.5 6s1.6-.5 2.03-1.68a.5.5 0 0 1 .94 0C10.9 5.5 11.74 6 12.5 6s1.6-.5 2.03-1.68A.5.5 0 0 1 15 4m0 5c.2 0 .4.13.47.32C15.9 10.5 16.74 11 17.5 11a.5.5 0 0 1 0 1c-.96 0-1.88-.5-2.5-1.41A3 3 0 0 1 12.5 12c-.96 0-1.88-.5-2.5-1.41A3 3 0 0 1 7.5 12c-.96 0-1.88-.5-2.5-1.41A3 3 0 0 1 2.5 12a.5.5 0 0 1 0-1c.76 0 1.6-.5 2.03-1.67a.5.5 0 0 1 .94 0C5.9 10.5 6.74 11 7.5 11s1.6-.5 2.03-1.68a.5.5 0 0 1 .94 0C10.9 10.5 11.74 11 12.5 11s1.6-.5 2.03-1.68A.5.5 0 0 1 15 9m.47 5.32a.5.5 0 0 0-.94 0C14.1 15.5 13.26 16 12.5 16s-1.6-.5-2.03-1.68a.5.5 0 0 0-.94 0C9.1 15.5 8.26 16 7.5 16s-1.6-.5-2.03-1.68a.5.5 0 0 0-.94 0C4.1 15.5 3.26 16 2.5 16a.5.5 0 1 0 0 1c.96 0 1.88-.5 2.5-1.41A3 3 0 0 0 7.5 17c.96 0 1.88-.5 2.5-1.41A3 3 0 0 0 12.5 17c.96 0 1.88-.5 2.5-1.41A3 3 0 0 0 17.5 17a.5.5 0 0 0 0-1c-.76 0-1.6-.5-2.03-1.68');

  function nettikon(n) {
    return document.documentElement.hasAttribute('data-kontor') && nettikoner[n];
  }
  var lager = {};
  function adresse(n, mørk) {
    var ikon = nettikon(n);
    var nøkkel = (ikon ? "nett:" : "") + n + (mørk ? ':m' : ':l');
    if (lager[nøkkel]) return lager[nøkkel];
    var farge = mørk ? '#e7e7e2' : '#2b2b29';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="' + farge +
      '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" color="' + farge + '">' + (ikon || I[n]) + '</svg>';
    return (lager[nøkkel] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }
  function mørkt() {
    try {
      return !!window.prefs.getBoolean('darkTheme');
    } catch (e) {
      return document.documentElement.getAttribute('data-theme') === 'dark';
    }
  }
  // Bytt ut motorens ikonoppslag. Branding-fila lastes før motorens bundle.js (som er «defer»), så grepet finnes
  // først ved DOMContentLoaded. Båndet tegnes etter at dokumentet er lastet, altså etterpå.
  function koble() {
    var u = window.app && window.app.LOUtil;
    if (!u || typeof u.getImageURL !== 'function' || u.getImageURL.skjold) return;
    var motorens = u.getImageURL;
    var vår = function (fil) {
      var n = navn(fil);
      return n ? adresse(n, mørkt()) : motorens.apply(this, arguments);
    };
    vår.skjold = true;
    u.getImageURL = vår;
    document.documentElement.classList.add('skjold-ikoner');
  }
  koble();
  document.addEventListener('DOMContentLoaded', koble);
  window.addEventListener('load', koble);
  return { navn: navn, adresse: adresse, alle: I, nettikon: nettikon };
})();
