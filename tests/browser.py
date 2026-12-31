"""Integration checks against the local test build, including real touch input."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent.parent
URL=(ROOT / ".cache/index.html").as_uri()

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,args=["--use-gl=angle","--use-angle=swiftshader"])
    errors=[]
    def page(width,height,touch=False):
        p=browser.new_page(viewport={"width":width,"height":height},has_touch=touch,is_mobile=touch)
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(URL,wait_until="load")
        p.wait_for_function("window.__gameTest")
        return p

    p=page(1440,900)
    p.evaluate("window.originalNav=document.querySelector('.menu nav');window.originalButton=document.querySelector('[data-act=next]')")
    p.locator("[data-act=next]").click()
    assert p.evaluate("originalNav===document.querySelector('.menu nav')&&originalButton===document.querySelector('[data-act=next]')")
    p.locator("[data-act=hangar]").click()
    p.evaluate("window.researchButton=document.querySelector('[data-act=research-arsenal]')")
    p.wait_for_timeout(200)
    p.screenshot(path=str(ROOT/".cache/hangar-before.png"))
    assert p.locator("#previewButton").inner_text()=="试射主炮"
    p.evaluate("__gameTest.profile.credits=1000;__gameTest.profile.unlocked=4")
    p.locator("[data-act=prev]").click()
    assert p.evaluate("researchButton===document.querySelector('[data-act=research-arsenal]')")
    p.locator("[data-act=research-arsenal]").click()
    assert p.evaluate("__gameTest.profile.arsenal===1&&__gameTest.profile.credits===820")
    p.locator("#previewButton").click()
    assert p.locator("#previewButton").inner_text()=="停止试射"
    p.locator("[data-act=previewNext]").click()
    assert "Lv.2" in p.locator("#rangeLabel").inner_text()
    p.wait_for_timeout(300)
    p.screenshot(path=str(ROOT/".cache/hangar-after.png"))
    p.locator("[data-act=play]").click()
    p.keyboard.down("w")
    p.wait_for_timeout(450)
    p.keyboard.up("w")
    assert p.evaluate("__gameTest.game.player.y<790")
    assert p.evaluate("__gameTest.game.shots.some(s=>!s.hostile)")
    p.evaluate("""() => {
      const g=__gameTest.game;
      g.pickups.push({id:999,x:g.player.x,y:g.player.y,value:10,age:0,attracted:false});
      __gameTest.step(.1)
    }""")
    assert p.evaluate("__gameTest.game.earned===10&&__gameTest.profile.credits===830")
    p.evaluate("__gameTest.game['nextSector']()")
    p.wait_for_function("__gameTest.game.sceneBlend>0.25")
    p.screenshot(path=str(ROOT/".cache/scene-transition.png"))
    p.wait_for_function("__gameTest.game.phase==='battle'",timeout=12000)
    assert p.evaluate("__gameTest.game.sector===1&&__gameTest.game.sceneBlend===1")
    p.screenshot(path=str(ROOT/".cache/scene-after.png"))
    p.keyboard.press("Escape")
    p.locator("[data-act=settings]").click()
    p.keyboard.press("Escape")
    p.locator("[data-act=resume]").click()

    m=page(390,844,True)
    m.locator("[data-act=hangar]").tap()
    m.wait_for_timeout(250)
    m.screenshot(path=str(ROOT/".cache/phone-hangar.png"))
    m.locator("[data-act=play]").tap()
    m.wait_for_timeout(100)
    start=m.evaluate("({x:__gameTest.game.player.x,y:__gameTest.game.player.y})")
    session=m.context.new_cdp_session(m)
    session.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":180,"y":700,"id":1}]})
    session.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":245,"y":515,"id":1}]})
    m.wait_for_timeout(750)
    session.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    position=m.evaluate("({x:__gameTest.game.player.x,y:__gameTest.game.player.y})")
    assert position["x"]>start["x"]+60 and position["y"]<start["y"]-100
    m.screenshot(path=str(ROOT/".cache/phone-flight.png"))
    m.wait_for_timeout(100)
    assert m.evaluate("__gameTest.game.shots.some(s=>!s.hostile)")
    if m.locator("[data-act=pause]").count():
        m.locator("[data-act=pause]").tap()
    m.locator("[data-act=quit]").tap()
    m.locator("[data-act=home]").tap()
    m.screenshot(path=str(ROOT/".cache/phone-menu.png"))
    assert not errors,errors
    print("PASS: menu continuity, live preview, permanent upgrades, auto-fire, resource bank, scene blend, desktop and touch flight")
    browser.close()
