// The heads of the pages as pipeline/pages.ts writes them, with and without the site's address.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { card, siteOf } from '../pipeline/card.ts';

const root = new URL('../', import.meta.url), scratch = new URL('shots/card-test/', root);
after(() => rmSync(scratch, { recursive: true, force: true }));
/** Writes all the pages into a folder of their own, from index.html as it is before the build. */
async function build(name: string, address: string): Promise<URL> {
  const to = new URL(`${name}/`, scratch);
  mkdirSync(to, { recursive: true });
  copyFileSync(new URL('index.html', root), new URL('index.html', to));
  await promisify(execFile)(process.execPath, [fileURLToPath(new URL('pipeline/pages.ts', root)), fileURLToPath(to), address]);
  return to;
}
const PAGES: [path: string, lang: string][] = [['', 'en'], ['places/umea/', 'en'], ['sv/platser/umea/', 'sv'], ['places/hobart/', 'en'], ['places/', 'en'], ['sv/platser/', 'sv']];
function head(dir: URL, path: string) {
  const html = readFileSync(new URL(`${path}index.html`, dir), 'utf8');
  const all = (re: RegExp) => [...html.matchAll(re)].map((m) => m[1]);
  const tag = (name: string) => { const found = all(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)">`, 'g')); assert.ok(found.length <= 1, `${path}: ${name} twice`); return found[0]; };
  return { html, tag, canonical: all(/<link rel="canonical" href="([^"]*)">/g), title: all(/<title>(.*?)<\/title>/g)[0] };
}

test('every page carries a whole card, and its addresses fit the site', async () => {
  const [bare, full] = await Promise.all([build('bare', ''), build('full', 'https://example.github.io/aurorahere/')]);
  const site = 'https://example.github.io/aurorahere';
  for (const dir of [bare, full]) for (const [path, lang] of PAGES) {
    const h = head(dir, path), where = `${dir === bare ? 'no address' : site}, /${path}`;
    assert.match(h.html, new RegExp(`<html lang="${lang}"`), where);
    assert.ok(!h.html.includes('<!--head-->'), where);
    assert.equal(h.tag('og:type'), 'website', where);
    assert.ok(h.title && h.tag('og:title') === h.title, where);
    assert.ok(h.tag('description') && h.tag('og:description') === h.tag('description'), where);
    assert.deepEqual([h.tag('og:image:width'), h.tag('og:image:height'), h.tag('twitter:card')], ['1200', '630', 'summary_large_image'], where);
    assert.match(h.tag('og:image:alt'), lang === 'sv' ? /^Grönt norrsken .*Kiruna.*\.$/ : /^Green aurora .*Kiruna.*\.$/, where);
    if (dir === full) {
      assert.equal(h.tag('og:image'), `${site}/og.jpg`, where);
      assert.equal(h.tag('og:url'), `${site}/${path}`, where);
      assert.deepEqual(h.canonical, [`${site}/${path}`], where);
    } else {
      // Followed from the page, the picture's address must end at the root of the site, in a folder too.
      assert.equal(new URL(h.tag('og:image'), `${site}/${path}`).href, `${site}/og.jpg`, where);
      assert.doesNotMatch(h.tag('og:image'), /^(https?:|\/)/, where);
      assert.equal(h.tag('og:url'), undefined, where);
      assert.equal(h.canonical.length, 0, where);
    }
  }
  // The front page says what it is in the README's own sentence.
  assert.ok(readFileSync(new URL('README.md', root), 'utf8').split('\n').includes(head(bare, '').tag('og:description')));
  assert.ok(existsSync(new URL('sitemap.xml', full)) && !existsSync(new URL('sitemap.xml', bare)));
  assert.doesNotMatch(readFileSync(new URL('sitemap.xml', full), 'utf8'), /aurorahere\/\//);
});

test('a last slash on the address makes no difference', () => {
  const write = (url: string) => card({ site: siteOf(url), path: '/places/umea/', up: '../../', lang: 'en', title: 'T', desc: 'D' });
  for (const url of ['https://example.org', 'https://example.github.io/aurorahere']) {
    assert.equal(write(`${url}/`), write(url));
    assert.ok(write(url).includes(`content="${url}/og.jpg"`) && write(url).includes(`href="${url}/places/umea/"`));
  }
});

test('an address that is not whole stops the build, and the value is shown', async () => {
  const run = promisify(execFile), to = fileURLToPath(new URL('wrong/', scratch));
  const stopped = (code: string) => run(process.execPath, ['--input-type=module', '-e', code], { cwd: fileURLToPath(root) });
  for (const url of ['not an address', 'example.org', 'https://', 'https:///aurora', 'ftp://example.org', 'https://example.org/a b', 'https://example.org/?a', 'https://example.org/#a', '/', ' ']) {
    await assert.rejects(stopped(`import { siteOf } from './pipeline/card.ts'; siteOf(${JSON.stringify(url)});`), (e: { code: number; stderr: string }) => {
      assert.equal(e.code, 1, url);
      assert.ok(e.stderr.startsWith(`Correct siteUrl in src/config.ts: it is "${url}", and must be`) && e.stderr.trim().split('\n').length === 1, e.stderr);
      return true;
    }, url);
  }
  await assert.rejects(run(process.execPath, [fileURLToPath(new URL('pipeline/pages.ts', root)), to, 'not an address']), { code: 1 });
  assert.ok(!existsSync(to), 'nothing is written');
  for (const url of ['', 'http://localhost:5313', 'https://example.org/', 'https://example.github.io/aurorahere']) assert.equal(siteOf(url), url.replace(/\/$/, ''));
});

test('the picture has the size the card says', () => {
  const b = readFileSync(new URL('public/og.jpg', root));
  let i = 2;
  while (b[i + 1] < 0xc0 || b[i + 1] > 0xc2) i += 2 + b.readUInt16BE(i + 2); // to the part of a JPEG file that holds its size
  assert.deepEqual([b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)], [1200, 630]);
});
