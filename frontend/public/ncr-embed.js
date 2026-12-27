/* Menyisipkan lampiran NCR sebagai objek tertanam (OLE "Package") ke dalam file .xlsx buatan ExcelJS.
   ExcelJS belum bisa menulis objek tertanam, jadi file hasil ExcelJS dibuka ulang dengan JSZip lalu
   ditambah: xl/embeddings/*.bin, ikon PNG, gambar VML, dan elemen <oleObjects> di sheet.
   Di Excel, ikon lampiran bisa diklik dua kali untuk membuka file aslinya.
   Dipakai di browser (window.NcrEmbed) dan di skrip uji node (module.exports). */
(function (root) {
  // CLSID Package {0003000C-0000-0000-C000-000000000046}, urutan byte seperti di disk
  const PACKAGE_CLSID = '0c00030000000000c000000000000046';

  // Nama file di Ole10Native memakai ANSI; huruf di luar Latin-1 diganti garis bawah
  function ansi(s) {
    const out = [];
    for (const ch of String(s)) {
      const c = ch.codePointAt(0);
      out.push(c >= 32 && c < 256 ? c : 95);
    }
    out.push(0);
    return out;
  }

  function ole10Native(name, data) {
    const label = ansi(name), path = ansi(name), tmp = ansi(name);
    const len = 2 + label.length + path.length + 4 + 4 + tmp.length + 4 + data.length;
    const out = new Uint8Array(4 + len);
    const dv = new DataView(out.buffer);
    let o = 0;
    dv.setUint32(o, len, true); o += 4;
    dv.setUint16(o, 2, true); o += 2;
    out.set(label, o); o += label.length;
    out.set(path, o); o += path.length;
    dv.setUint16(o, 0, true); o += 2;
    dv.setUint16(o, 3, true); o += 2;
    dv.setUint32(o, tmp.length, true); o += 4;
    out.set(tmp, o); o += tmp.length;
    dv.setUint32(o, data.length, true); o += 4;
    out.set(data, o);
    return out;
  }

  function compObj() {
    const b = [0x01, 0x00, 0xfe, 0xff, 0x03, 0x0a, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff,
      0x0c, 0x00, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46];
    const str = (s) => { b.push(s.length + 1, 0, 0, 0); for (const ch of s) b.push(ch.charCodeAt(0)); b.push(0); };
    str('OLE Package');
    b.push(0, 0, 0, 0); // tanpa format clipboard
    str('Package');
    b.push(0xf4, 0x39, 0xb2, 0x71, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    return new Uint8Array(b);
  }

  function oleBin(CFB, name, data) {
    const cfb = CFB.utils.cfb_new();
    CFB.utils.cfb_add(cfb, '\u0001Ole10Native', ole10Native(name, data));
    CFB.utils.cfb_add(cfb, '\u0001CompObj', compObj());
    cfb.FileIndex[0].clsid = PACKAGE_CLSID;
    CFB.utils.cfb_gc(cfb);
    return new Uint8Array(CFB.write(cfb, { type: 'array', fileType: 'cfb' }));
  }

  const xmlEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function vml(idmap, shapes) {
    return '<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">' +
      '<o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="' + idmap + '"/></o:shapelayout>' +
      '<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f">' +
      '<v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/>' +
      '<v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/>' +
      '<v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/>' +
      '<v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/>' +
      '<o:lock v:ext="edit" aspectratio="t"/></v:shapetype>' +
      shapes.map((s) =>
        '<v:shape id="_x0000_s' + s.sid + '" type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;width:' + s.w + 'px;height:' + s.h + 'px;z-index:' + s.z + '" filled="t" fillcolor="window [65]" stroked="t" strokecolor="windowText [64]" o:insetmode="auto">' +
        '<v:fill color2="window [65]"/><v:imagedata o:relid="' + s.imgRel + '" o:title="' + xmlEsc(s.name) + '"/>' +
        '<x:ClientData ObjectType="Pict"><x:SizeWithCells/><x:Anchor>' + [s.col, s.dx, s.row, s.dy, s.col, s.dx + s.w, s.row, s.dy + s.h].join(', ') +
        '</x:Anchor><x:CF>Pict</x:CF><x:AutoPict/></x:ClientData></v:shape>').join('') +
      '</xml>';
  }

  const rel = (id, type, target) => '<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + type + '" Target="' + target + '"/>';

  const EMU_PT = 12700, EMU_PX = 9525;
  const pos = (col, colOff, row, rowOff) =>
    '<xdr:col>' + col + '</xdr:col><xdr:colOff>' + Math.round(colOff) + '</xdr:colOff><xdr:row>' + row + '</xdr:row><xdr:rowOff>' + Math.round(rowOff) + '</xdr:rowOff>';

  /* plan: [{ sheet: 'NCR-160', objects: [{ col, row, x, top, w, h, name, data: Uint8Array, icon: Uint8Array (PNG) }] }]
     col/row mulai dari 0. x, w, h dalam piksel; top dalam poin dari atas baris.
     Posisi utama memakai anchor EMU (tidak bergantung skala layar); VML hanya cadangan untuk Excel lama.
     Mengembalikan Uint8Array .xlsx baru. */
  async function embed(xlsx, plan, JSZip, CFB) {
    const zip = await JSZip.loadAsync(xlsx);
    const wbXml = await zip.file('xl/workbook.xml').async('string');
    const wbRels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    let types = await zip.file('[Content_Types].xml').async('string');
    const addDefault = (ext, ct) => {
      if (!new RegExp('<Default Extension="' + ext + '"', 'i').test(types)) types = types.replace('<Default ', '<Default Extension="' + ext + '" ContentType="' + ct + '"/><Default ');
    };
    let nBin = 0, nImg = 0;
    for (const [si, part] of plan.entries()) {
      if (!part.objects.length) continue;
      const sheetTag = [...wbXml.matchAll(/<sheet [^>]*>/g)].map((m) => m[0]).find((t) => (t.match(/name="([^"]*)"/) || [])[1] === xmlEsc(part.sheet));
      if (!sheetTag) continue;
      const rid = sheetTag.match(/r:id="([^"]+)"/)[1];
      const target = wbRels.match(new RegExp('Id="' + rid + '"[^>]*Target="([^"]+)"'))[1].replace(/^\/?xl\//, '');
      const sheetPath = 'xl/' + target;
      const sheetFile = sheetPath.split('/').pop();
      const relsPath = 'xl/worksheets/_rels/' + sheetFile + '.rels';
      let sheet = await zip.file(sheetPath).async('string');
      if (sheet.includes('<legacyDrawing')) throw new Error('Sheet ' + part.sheet + ' sudah punya gambar VML.');
      let rels = zip.file(relsPath) ? await zip.file(relsPath).async('string')
        : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
      const idmap = si + 1;
      const vmlName = 'vmlAtt' + idmap + '.vml';
      let vmlRels = '';
      const shapes = [], oles = [];
      part.objects.forEach((o, k) => {
        nBin++; nImg++;
        const binName = 'oleAtt' + nBin + '.bin', imgName = 'attIcon' + nImg + '.png';
        zip.file('xl/embeddings/' + binName, oleBin(CFB, o.name, o.data));
        zip.file('xl/media/' + imgName, o.icon);
        const sid = idmap * 1024 + k + 1, oid = 'rIdAttO' + (k + 1), iid = 'rIdAttI' + (k + 1);
        rels = rels.replace('</Relationships>', rel(oid, 'oleObject', '../embeddings/' + binName) + rel(iid, 'image', '../media/' + imgName) + '</Relationships>');
        vmlRels += rel('rIdI' + (k + 1), 'image', '../media/' + imgName);
        const dy = Math.round((o.top * 4) / 3);
        shapes.push({ ...o, dx: o.x, dy, sid, z: k + 1, imgRel: 'rIdI' + (k + 1) });
        const legacy = '<oleObject progId="Package" dvAspect="DVASPECT_ICON" shapeId="' + sid + '" r:id="' + oid + '"';
        oles.push('<mc:AlternateContent><mc:Choice Requires="x14">' + legacy + '><objectPr defaultSize="0" autoPict="0" r:id="' + iid + '">' +
          '<anchor moveWithCells="1" sizeWithCells="1"><from>' + pos(o.col, o.x * EMU_PX, o.row, o.top * EMU_PT) + '</from>' +
          '<to>' + pos(o.col, (o.x + o.w) * EMU_PX, o.row, o.top * EMU_PT + o.h * EMU_PX) + '</to></anchor></objectPr></oleObject>' +
          '</mc:Choice><mc:Fallback>' + legacy + '/></mc:Fallback></mc:AlternateContent>');
      });
      zip.file('xl/drawings/' + vmlName, vml(idmap, shapes));
      zip.file('xl/drawings/_rels/' + vmlName + '.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + vmlRels + '</Relationships>');
      rels = rels.replace('</Relationships>', rel('rIdAttV', 'vmlDrawing', '../drawings/' + vmlName) + '</Relationships>');
      zip.file(relsPath, rels);
      // Namespace untuk anchor objek (x14, xdr, mc) di elemen <worksheet>
      const ns = { 'xmlns:mc': 'http://schemas.openxmlformats.org/markup-compatibility/2006', 'xmlns:x14': 'http://schemas.microsoft.com/office/spreadsheetml/2009/9/main',
        'xmlns:xdr': 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing' };
      sheet = sheet.replace(/<worksheet [^>]*>/, (tag) => Object.entries(ns).reduce((t, [k, v]) => (t.includes(k + '=') ? t : t.replace(/>$/, ' ' + k + '="' + v + '">')), tag));
      const add = '<legacyDrawing r:id="rIdAttV"/><oleObjects>' + oles.join('') + '</oleObjects>';
      const dm = sheet.match(/<drawing [^>]*\/>/);
      if (dm) sheet = sheet.replace(dm[0], dm[0] + add);
      else {
        const at = ['<tableParts', '<extLst', '</worksheet>'].map((t) => sheet.indexOf(t)).filter((i) => i >= 0)[0];
        sheet = sheet.slice(0, at) + add + sheet.slice(at);
      }
      zip.file(sheetPath, sheet);
    }
    if (nBin) {
      addDefault('bin', 'application/vnd.openxmlformats-officedocument.oleObject');
      addDefault('vml', 'application/vnd.openxmlformats-officedocument.vmlDrawing');
      addDefault('png', 'image/png');
      zip.file('[Content_Types].xml', types);
    }
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  const api = { embed, oleBin, ole10Native };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NcrEmbed = api;
})(typeof window !== 'undefined' ? window : globalThis);
