"""Black box subpath tests. Use --live after deployment, with the same staged files."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import threading
from urllib.parse import urljoin
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from release import ROOT, WEB


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(path, live):
    if live:
        yield 'https://loaff123.github.io/slotrig/'
        return
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=path)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/slotrig/'
        finally:
            server.shutdown()


def run(browser, base, width, height, folder, axe):
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width<=390)
    page.set_default_timeout(8000)
    errors, hits, scans = [], set(), []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    page.on('requestfailed', lambda r: errors.append((r.url,r.failure)))
    page.on('response',lambda r:hits.add(r.url) if r.ok or r.status==304 else errors.append(r.status))
    loc=page.locator

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def audit(stage):
        if not axe:
            return
        if not page.evaluate("typeof axe === 'object'"):
            page.add_script_tag(path=axe)
        result=page.evaluate("""async () => {
          const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
          return {pass:a.passes.length, review:a.incomplete.flatMap(v=>v.nodes.map(n=>[v.id,n.target[0],n.failureSummary])),
            violations:a.violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])])}
        }""")
        review=result.pop('review')
        for rule,target,reason in review:
            assert rule=='color-contrast',(stage,target,reason)
            assert loc(target).first.evaluate("e=>['P','SELECT','TEXTAREA'].includes(e.tagName)") or target in ['#editTitle','#error','#use','#cancel','#schema','#textLabel'],(stage,target,reason)
            # Test text contrast against the opaque background directly.
            assert loc(target).evaluate("""e=>{
              const luminance=s=>{
                const v=s.match(/[0-9]+/g).map(Number).map(n=>n/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
                return .2126*v[0]+.7152*v[1]+.0722*v[2]
              }
              e.scrollIntoView({block:'center',inline:'center'})
              const r=e.getBoundingClientRect(),style=getComputedStyle(e)
              const bg=style.backgroundColor==='rgba(0, 0, 0, 0)'?getComputedStyle(e.parentElement).backgroundColor:style.backgroundColor
              const a=luminance(style.color), b=luminance(bg)
              return bg.startsWith('rgb(') && (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5 &&
                [.2,.5,.8].every(i=>[.3,.7].every(j=>document.elementFromPoint(r.left+i*r.width,r.top+j*r.height)===e))
            }"""),target
        result['contrastChecks']=len(review)
        assert not result['violations'],(width,stage,result)
        scans.append([stage,result])

    def save(sel):
        with page.expect_download() as info:
            loc(sel).click()
        return info.value.path().read_bytes()

    def shots(suffix):
        page.evaluate("window.scrollTo(0,0)")
        page.mouse.move(0,0)
        layout()
        page.screenshot(path=folder/f'{width}{suffix}.jpg',full_page=True,quality=68)

    page.goto(base,wait_until='networkidle')
    assert {base,*[base+f for f in WEB if f.endswith(('.mjs','.css'))]}<=hits,hits

    def stats():
        return loc('#stats b').all_text_contents()

    original=['5','48','26','1']
    assert stats()==original
    assert loc('#grid i').count()==512
    assert loc('#grid .selected').count()==32
    assert loc('#pick option').all_text_contents()==['1.033','1.065']
    audit('desk')
    shots('')
    data=json.loads(save('#save'))
    assert data['job']==json.loads(save('#job'))
    assert data['result']==json.loads((ROOT/'evidence/demo.json').read_text())==data['view']
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','demo','--csv'],cwd=ROOT)
    loc('#pin').press('Enter')
    assert json.loads(save('#save'))['view']['count']=='13'
    loc('#pick').focus()
    page.keyboard.press('End')
    loc('#pin').press('Enter')
    assert '13 ' in loc('#note').text_content()
    alt=json.loads(save('#save'))
    assert alt['pin']==dict(id='Wash-A',start=65)
    assert alt['view']['starts'][1:4]==[65,97,129] and alt['view']['count']=='13'
    assert b'Wash-C,32,1,97,1,129,160,move,3,false' in save('#csv')
    loc('#clear').click()
    assert json.loads(save('#save'))==data
    loc('#grid i[data-index="4"]').first.click()
    assert 'Keeping it is infeasible' in loc('#detail').text_content()
    assert 'Must move' in loc('#detail').text_content()
    loc('#rows button').nth(6).press('Enter')
    assert loc('#pick option').count()==13
    loc('#sample').select_option('pars')
    assert stats()==['2','14','1','2']
    assert '10 / 14' in loc('#detail').text_content()
    loc('#sample').select_option('split')
    loc('#universe').select_option('2')
    assert loc('#grid .move').count()==108
    loc('#sample').select_option('clash')
    assert loc('#csv').is_disabled() and stats()==['4','5']
    assert json.loads(save('#save'))['result']==dict(ok=False,failed=4,starts=[17,33,65,97])
    layout()
    audit('infeasible')
    loc('#edit').click()
    old=loc('#text').input_value()
    loc('#text').fill(old.replace('Beam-1 32','Beam-1 0'))
    loc('#use').click()
    assert 'width' in loc('#error').text_content()
    audit('invalid')
    layout()
    loc('#text').fill(old.replace('Beam-1 32 177 2 1','Beam-1 32 177 2 0').replace('Wash-A','Test_A'))
    loc('#use').click()
    assert stats()==original and 'Test_A' in loc('#rows').text_content()
    loc('#sample').select_option('demo')
    loc('#sample').select_option('custom')
    assert 'Test_A' in loc('#rows').text_content()
    loc('#edit').click()
    rig=json.loads(json.dumps(data['job']))
    rig['fixtures'][0]['id']='W'*24
    loc('#text').fill(json.dumps(rig))
    loc('#use').click()
    layout()
    loc('#edit').click()
    loc('#text').fill(json.dumps(data['job']))
    loc('#use').click()
    assert json.loads(save('#save'))==data
    loc('#sample').select_option('demo')
    loc('#language').press('Enter')
    assert loc('html').get_attribute('lang')=='zh-Hans'
    assert '必改' in loc('#stats').text_content()
    shots('-zh')
    loc('#edit').click()
    page.keyboard.press('Escape')
    assert not loc('#editor').is_visible()
    page.reload(wait_until='networkidle')
    assert stats()==original and loc('html').get_attribute('lang')=='en'
    assert not errors and all(s.startswith(base) for s in hits),(errors,hits)
    print(json.dumps(dict(width=width,height=height,scans=scans,errors=errors,
                          resources=sorted(s[len(base):] for s in hits))),flush=True)
    page.close()
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    target=args.output/'stage'/'slotrig'
    target.mkdir(exist_ok=True,parents=True)
    for f in WEB:
        shutil.copyfile(ROOT/f,target/f)
    assert sorted(p.name for p in target.iterdir())==sorted(WEB)
    with serve(target.parent,args.live) as base,sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print('Chromium',b.version,'live' if args.live else 'staged')
        for f in WEB:
            if f=='.nojekyll':
                continue
            with urlopen(urljoin(base, '' if f=='index.html' else f),timeout=20) as r:
                assert r.status==200 and r.read()==(ROOT/f).read_bytes(),(f,r.status)
        for w,h in [(1366,900),(390,844),(320,740),(768,1024)]:
            run(b,base,w,h,args.output,args.axe)
        b.close()
