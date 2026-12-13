// Additional workflow checks against a local static export, without a production AI endpoint.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4321/');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
const photo = await sharp('scripts/fixtures/meeting-room.jpg').resize(320,200).png().toBuffer();
const image = {name:'photo.png',mimeType:'image/png',buffer:photo};
const corrupt = {...image, name:'invalid.png',buffer:Buffer.from('corrupt')};
const rgb = content => sharp(content).removeAlpha().raw().toBuffer();

async function download(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'),button.click()]);
  return fs.readFile(await file.path());
}

async function editor(page, tool) {
  const input = page.getByTestId('file-input');
  await input.setInputFiles(corrupt);
  await page.getByRole('alert').filter({hasText:corrupt.name}).waitFor();
  assert.equal(await page.getByTestId('editor-download').count(),0);
  await input.setInputFiles(tool === 'merge-images' ? [image, {...image,name:'second.png'}] : image);
  switch (tool) {
    case 'rotate-image': await page.getByTestId('rotate-right').click(); break;
    case 'add-watermark': await page.getByTestId('watermark-text').fill('Test'); break;
    case 'black-and-white-photo': await page.getByTestId('filter-bw').click(); break;
    case 'merge-images': await page.getByRole('button',{name:'Move second.png up'}).click(); break;
    case 'blur-image': await page.getByRole('button',{name:'Whole image'}).click(); break;
    case 'image-color-picker': {
      await page.locator('canvas.is-pickable').click();
      await page.getByText('Picked color',{exact:true}).waitFor();
      assert.match(await page.getByTestId('color-values').innerText(), /#[0-9a-f]{6}/i);
      await page.getByRole('button',{name:'New image'}).click();
      await page.getByRole('button',{name:'Try a one-pixel stripe'}).click();
      const x = page.getByLabel('X (0–1599)'), y = page.getByLabel('Y (0–899)');
      await x.fill('799'); await y.fill('450'); await y.press('Enter');
      assert.match(await page.getByTestId('color-values').innerText(), /#15803D/);
      await x.fill('1600');
      assert.ok(await page.getByRole('button',{name:'Pick pixel'}).isDisabled());
      assert.equal(await page.getByTestId('color-values').count(),0,'Invalid edits must hide stale copy buttons');
      await x.fill('798'); await x.press('Enter');
      await page.getByRole('button',{name:'Use as contrast reference'}).click();
      await x.fill('800'); await x.press('Enter');
      await page.getByText('1.843:1 · Below both text thresholds',{exact:true}).waitFor();
      await x.fill('799');
      assert.equal(await page.getByRole('status').filter({hasText:/1[.]843:1/}).count(),0);
      await x.press('Enter');
      await page.getByText('1.03:1 · Below both text thresholds',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Clear reference'}).click();
      assert.equal(await page.getByText(/1[.]03:1/).count(),0);
      return;
    }
    case 'image-to-base64': {
      const uri = await page.getByTestId('b64-data-uri').inputValue();
      assert.equal(uri, 'data:image/png;base64,' + photo.toString('base64'));
      return;
    }
    case 'photo-checker': {
      await page.getByTestId('pc-results').waitFor({timeout:60000});
      assert.match(await page.getByTestId('pc-results').innerText(),/320\s*×\s*200/);
      return;
    }
  }
  const output = await download(page,page.getByTestId('editor-download'));
  const {width,height} = await sharp(output).metadata();
  if (tool === 'merge-images') {
    assert.ok(width >= 640 || height >= 400);
    return;
  }
  assert.deepEqual([width,height],tool === 'rotate-image' ? [200,320] : [320,200]);
  const pixels = await rgb(output);
  assert.ok(!pixels.equals(await rgb(photo)), 'Output must change');
  if (tool === 'black-and-white-photo') {
    for(let i=0;i<pixels.length;i+=3) assert.ok(pixels[i] === pixels[i+1] && pixels[i] === pixels[i+2]);
  }
}

async function notice(page) {
  await page.getByRole('button',{name:'Try an example'}).click();
  await page.getByRole('button',{name:'Find the upload rules'}).click();
  const edit = page.locator('.nr-card__head').getByRole('button',{ name: /^Edit / });
  await edit.first().waitFor();
  assert.equal(await edit.count(), 4);
  for (let i = 0; i < 4; i++) await edit.first().click();
  const sizes = page.locator('[data-field="pixels"] input');
  await sizes.first().waitFor();
  assert.deepEqual(await sizes.evaluateAll(nodes => nodes.map(n => n.value)),['200','230','140','60','240','240']);
}

async function kit(page) {
  await page.getByTestId('kit-mode-manual').click();
  await page.getByTestId('kit-need-signature').check();
  await page.getByTestId('kit-next-1').click();
  await page.getByTestId('kit-input-signature').setInputFiles(image);
  await page.getByTestId('kit-next-2').click();
  const zip = await JSZip.loadAsync(await download(page,page.getByTestId('kit-zip')));
  const signature = await zip.file('signature.jpg').async('nodebuffer');
  assert.equal((await sharp(signature).metadata()).format,'jpeg');
}

async function pdf(page) {
  const input = page.getByTestId('file-input');
  const file = {name:'document.pdf',mimeType:'application/pdf',buffer:Buffer.from('invalid PDF')};
  await input.setInputFiles(file);
  await page.getByRole('button',{name:/Compress to .* or less/}).click();
  await page.locator('.pdfc-alert').waitFor();
  const document = await PDFDocument.create();
  for (let i = 0; i < 3; i++) {
    const image = await document.embedJpg(await fs.readFile('scripts/fixtures/meeting-room.jpg'));
    document.addPage([600,400]).drawImage(image,{width:600,height:400});
  }
  file.buffer = Buffer.from(await document.save());
  await input.setInputFiles(file);
  await page.getByRole('button',{name:/Compress to .* or less/}).click();
  const bytes = await download(page,page.getByRole('button',{name:'Download PDF',exact:true}));
  assert.equal((await PDFDocument.load(bytes)).getPageCount(),3);
  assert.ok(bytes.length < file.buffer.length);
}

async function cutout(page) {
  const button = name => page.getByRole('button', { name, exact: true });
  await page.getByLabel('Keep existing transparency').check();
  await button('Try a sample').click();
  await page.getByText('Refine edges', { exact: true }).click();
  await page.getByText('Place a brush spot by coordinates', { exact: true }).click();
  await button('Brush on image').click();
  await page.keyboard.press('Escape');
  assert.ok(await button('Brush on image').evaluate(el => {
    const r = el.getBoundingClientRect();
    return el === document.activeElement && r.top >= document.querySelector('.site-header').getBoundingClientRect().bottom && r.bottom <= innerHeight;
  }));
  const save = () => download(page, button('Download image'));
  const original = await save();
  const coords = async (x, y) => {
    await page.getByLabel(/^X pixel/).fill(String(x));
    await page.getByLabel(/^Y pixel/).fill(String(y));
  };
  await button('Check transparency').click();
  await page.getByText(/Trimmed PNG: 310 × 332 px.*X 25, Y 68 px.*Right margin: 97 px. Bottom: 0 px/).waitFor();
  await page.getByText('Trim transparent margins', { exact: true }).click();
  const trimmed = await sharp(await download(page, button('Download trimmed PNG'))).ensureAlpha().raw().toBuffer();
  const aligned = await sharp(original).extract({ left: 25, top: 68, width: 310, height: 332 }).ensureAlpha().raw().toBuffer();
  assert.ok(trimmed.equals(aligned), 'Reported placement must match all trimmed RGBA pixels');
  await button('Pick coordinates on image').click();
  await page.locator('.cutout-stage canvas').click();
  assert.ok(await page.getByRole('group', { name: 'Brush coordinates' }).evaluate(el => {
    const r = el.getBoundingClientRect();
    return el === document.activeElement && r.top >= document.querySelector('.site-header').getBoundingClientRect().bottom && r.bottom <= innerHeight;
  }));
  assert.ok(await button('Undo brush stroke').isDisabled(), 'A pick alone does not edit the image');
  await coords(190, 170);
  await button('Set as line start').click();
  await coords(250, 229);
  await page.getByLabel('Use an oval instead of a box').check();
  await button('Clear inside oval').click();
  const { data, info } = await sharp(await save()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [432, 400]);
  const before = await sharp(original).ensureAlpha().raw().toBuffer();
  const offset = (x, y) => (y * info.width + x) * 4;
  assert.equal(before[offset(220, 200) + 3], 255);
  assert.equal(data[offset(220, 200) + 3], 0);
  for (const x of [190, 250]) for (const y of [170, 229]) {
    assert.equal(data.readUInt32LE(offset(x, y)), before.readUInt32LE(offset(x, y)));
  }
  await button('Undo brush stroke').click();
  assert.ok((await save()).equals(original));
}

const cases = ['remove-image-background','rotate-image','add-watermark','black-and-white-photo','blur-image','merge-images',
  'image-color-picker','image-to-base64','photo-checker','compress-pdf-to-kb','form-notice-reader','application-kit'];
const selected = process.argv.length > 2 ? process.argv.slice(2) : cases;
try {
  for(const tool of selected) {
    assert.ok(cases.includes(tool));
    const page = await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (['http:', 'https:'].includes(url.protocol) && (url.origin !== base.origin || route.request().method() !== 'GET')) {
        errors.push('Unexpected network request to '+url.origin);
        return route.abort();
      }
      return route.continue();
    });
    try {
      const url = new URL('/tools/'+tool+'/',base).href;
      if (tool === 'image-color-picker') {
        // The static page must not offer actions that silently fail before React is ready.
        const cold = await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:800}});
        try {
          await cold.route('**/*',route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
          await cold.goto(url);
          assert.ok(await cold.getByRole('button',{name:'Loading picker…'}).isDisabled());
          assert.ok(await cold.getByRole('button',{name:/Upload images/}).isDisabled());
          await cold.getByText('How do I check text contrast in a screenshot?').click();
          assert.ok(await cold.getByText(/The orange looks different/).isVisible());
        } finally { await cold.close(); }
      }
      await page.goto(url,{waitUntil:'networkidle'});
      const check = {'remove-image-background':cutout,'form-notice-reader':notice,'application-kit':kit,'compress-pdf-to-kb':pdf}[tool] || editor;
      await check(page,tool);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Horizontal overflow');
      assert.deepEqual(errors,[]);
      console.log(tool,'passed');
    } catch(error) {
      console.error(tool,error.message,errors);
      process.exitCode = 1;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
