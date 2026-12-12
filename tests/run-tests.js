/* Umt3D Studio — tarayıcı tabanlı testler (Playwright + Chromium).
   Kullanım: node tests/run-tests.js            (proje kökünden)
   Yerel bir HTTP sunucusu açar, sayfaları yükler ve kontrolleri çalıştırır. */
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');

const PORT = 8790;
const BASE = `http://localhost:${PORT}`;
let failures = 0, passes = 0;

function check(name, cond, detail){
  if(cond){ passes++; console.log('  ✓ ' + name); }
  else { failures++; console.log('  ✗ ' + name + (detail !== undefined ? ' → ' + JSON.stringify(detail) : '')); }
}
function near(a, b, eps){ return Math.abs(a - b) <= eps; }

(async () => {
  const root = path.resolve(__dirname, '..');
  const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: root, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 700));
  const browser = await chromium.launch();
  try{
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));

    await page.goto(BASE + '/calculator.html', { waitUntil: 'load' });
    await page.waitForFunction(() => window.Umt3D !== undefined);

    console.log('Başlangıç rehberi ve atölye profilleri');
    const guideOpen = await page.locator('#onboardingGuide').evaluate(el => el.open);
    check('İlk kullanım rehberi ilk ziyarette açık', guideOpen);
    await page.evaluate(() => {
      localStorage.removeItem('umt3d_workshops_v1');
      localStorage.setItem('umt3d_calc_profile_v1', JSON.stringify({elecPrice:'3.25', margin:'42'}));
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const migrated = await page.evaluate(() => ({
      name: document.querySelector('#workshopSelect').selectedOptions[0].textContent,
      electricity: document.querySelector('#elecPrice').value,
      profiles: JSON.parse(localStorage.getItem('umt3d_workshops_v1')).profiles.length
    }));
    check('Eski ayarlar varsayılan atölye profiline taşınır', migrated.name === 'Atölyem' && migrated.electricity === '3.25' && migrated.profiles === 1, migrated);

    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('umt3d_workshops_v1'));
      state.profiles.find(profile => profile.id === state.activeId).settings.materialBrand = 'Eski Özel Marka';
      localStorage.setItem('umt3d_workshops_v1', JSON.stringify(state));
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.Umt3D !== undefined);
    check('Önceki serbest metin marka ayarı korunur',
      await page.locator('#materialBrand').inputValue() === '__custom_brand__' &&
      await page.locator('#customMaterialBrand').inputValue() === 'Eski Özel Marka');

    const brandOptions = await page.locator('#materialBrand option').allTextContents();
    check('Filament markaları açılır listeden seçilebilir',
      brandOptions.includes('eSUN') && brandOptions.includes('Polymaker') && brandOptions.length > 50, {count:brandOptions.length});
    await page.locator('#materialBrand').selectOption('eSUN');
    await page.waitForFunction(() => {
      const state = JSON.parse(localStorage.getItem('umt3d_workshops_v1'));
      return state.profiles.find(profile => profile.id === state.activeId).settings.materialBrand === 'eSUN';
    });
    await page.locator('#materialBrand').selectOption('__custom_brand__');
    await page.locator('#customMaterialBrand').fill('Yerel Filament Markası');
    await page.waitForFunction(() => {
      const state = JSON.parse(localStorage.getItem('umt3d_workshops_v1'));
      return state.profiles.find(profile => profile.id === state.activeId).settings.materialBrand === 'Yerel Filament Markası';
    });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.Umt3D !== undefined);
    check('Listede olmayan özel marka yeniden yüklemede korunur',
      await page.locator('#materialBrand').inputValue() === '__custom_brand__' &&
      await page.locator('#customMaterialBrand').inputValue() === 'Yerel Filament Markası');
    await page.locator('#materialBrand').selectOption('eSUN');

    const defaultWorkshop = await page.locator('#workshopSelect').inputValue();
    await page.locator('#workshopName').fill('Deneme Atölyesi');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.locator('#workshopNew').click()
    ]);
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const secondWorkshop = await page.locator('#workshopSelect').inputValue();
    await page.locator('#elecPrice').fill('4.1');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.locator('#workshopSelect').selectOption(defaultWorkshop)
    ]);
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const defaultElectricity = await page.locator('#elecPrice').inputValue();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.locator('#workshopSelect').selectOption(secondWorkshop)
    ]);
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const secondElectricity = await page.locator('#elecPrice').inputValue();
    check('Profiller arasında ayarlar birbirinden bağımsız saklanır', defaultElectricity === '3.25' && secondElectricity === '4.1', {defaultElectricity, secondElectricity});

    await page.locator('#priceCard summary').click();
    await page.locator('#priceList input[data-key="f:pla"]').fill('777');
    await page.locator('#priceSave').click();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.locator('#workshopSelect').selectOption(defaultWorkshop)
    ]);
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const defaultMaterialPrice = await page.locator('#filPrice').inputValue();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.locator('#workshopSelect').selectOption(secondWorkshop)
    ]);
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const secondMaterialPrice = await page.locator('#filPrice').inputValue();
    check('Özel malzeme fiyatları profile göre saklanır', defaultMaterialPrice === '650' && secondMaterialPrice === '777', {defaultMaterialPrice, secondMaterialPrice});
    await page.evaluate(() => { document.getElementById('priceCard').open = true; });
    await page.locator('#priceReset').click();

    console.log('Teklif, maliyet ve sipariş akışları');
    await page.locator('#maintenanceRate').fill('20');
    await page.locator('#packagingFee').fill('15');
    const addedCosts = await page.evaluate(() => ({
      maintenance: window.__lastCalc.maintenanceTRY,
      packaging: window.__lastCalc.packagingTRY,
      totalHours: Number(document.querySelector('#hours').value) + Number(document.querySelector('#minutes').value) / 60
    }));
    check('Bakım ve paketleme maliyeti toplam hesaba eklenir',
      near(addedCosts.maintenance, addedCosts.totalHours * 20, 0.001) && addedCosts.packaging === 15, addedCosts);

    await page.locator('#platformFee').fill('8');
    await page.locator('#marketplacePresetName').fill('Etsy example');
    await page.locator('#marketplacePresetSave').click();
    const feePreset = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('umt3d_workshops_v1'));
      const active = state.profiles.find(profile => profile.id === state.activeId);
      return active.settings.marketplaceFeePresets[0];
    });
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.locator('#workshopSelect').selectOption(defaultWorkshop)
    ]);
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const defaultFeePresetCount = await page.locator('#marketplacePreset option').count();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'load' }),
      page.locator('#workshopSelect').selectOption(secondWorkshop)
    ]);
    await page.waitForFunction(() => window.Umt3D !== undefined);
    check('Pazaryeri komisyon ayarları atölye profiline özeldir',
      defaultFeePresetCount === 1 && await page.locator('#marketplacePreset option').count() === 2, {defaultFeePresetCount});
    await page.locator('#platformFee').fill('0');
    await page.locator('#marketplacePreset').selectOption(feePreset.id);
    check('Kaydedilen pazaryeri oranı seçilince uygulanır', await page.locator('#platformFee').inputValue() === '8', feePreset);

    await page.locator('#quoteBtn').click();
    await page.locator('#custName').fill('Test Customer');
    await page.locator('#partName').fill('Test Part');
    await page.locator('#custEmail').fill('customer@example.com');
    await page.locator('#custPhone').fill('5551234567');
    const quote = await page.locator('#quoteCard').innerText();
    check('Müşteri bilgisi ve teklif koşulları yazdırılabilir teklifte görünür',
      quote.includes('Test Customer') && quote.includes('customer@example.com') && quote.includes('Son geçerlilik') && quote.includes('Tahmini teslim'));
    await page.emulateMedia({media:'print'});
    const printLayout = await page.evaluate(() => ({
      quote: getComputedStyle(document.querySelector('#quoteSection')).display,
      quoteCard: getComputedStyle(document.querySelector('#quoteCard')).display,
      costTicket: getComputedStyle(document.querySelector('#ticketCard')).display
    }));
    check('PDF yazdırma görünümünde yalnızca teklif kartı kalır',
      printLayout.quote === 'block' && printLayout.quoteCard !== 'none' && printLayout.costTicket === 'none', printLayout);
    await page.emulateMedia({media:'screen'});
    await page.locator('#histSaveBtn').click();
    await page.locator('#historySearch').fill('Test Customer');
    check('Teklif geçmişi müşteri adına göre aranabilir', await page.locator('#historyList .hist-row').count() === 1);
    await page.locator('#spoolName').fill('PLA test');
    await page.locator('#spoolGrams').fill('1000');
    await page.locator('#spoolThreshold').fill('100');
    await page.locator('#spoolAdd').click();
    await page.locator('#spoolSelect').selectOption({index:1});
    await page.locator('#orderAddBtn').click();
    await page.locator('#orderList .order-status').first().selectOption('completed');
    const completedOrderStock = await page.evaluate(() => ({
      order: JSON.parse(localStorage.getItem('umt3d_orders_v1'))[0],
      spool: JSON.parse(localStorage.getItem('umt3d_spools_v1'))[0]
    }));
    check('Sipariş tamamlanınca bağlı makaradan filament bir kez düşülür',
      completedOrderStock.order.status === 'completed' && completedOrderStock.order.stockDeducted &&
      completedOrderStock.spool.remaining === 1000 - completedOrderStock.order.weightG, completedOrderStock);
    await page.locator('#orderList .order-status').first().selectOption('production');
    await page.locator('#orderList .order-status').first().selectOption('completed');
    check('Tamamlanan siparişi yeniden işaretlemek ikinci kez stok düşmez',
      (await page.evaluate(() => JSON.parse(localStorage.getItem('umt3d_spools_v1'))[0].remaining)) === completedOrderStock.spool.remaining);
    await page.locator('#spoolName').fill('Low stock test');
    await page.locator('#spoolGrams').fill('50');
    await page.locator('#spoolThreshold').fill('50');
    await page.locator('#spoolAdd').click();
    check('Düşük stok eşiği uyarı gösterir', await page.locator('#spoolList .spool-row.is-low').count() === 1);
    await page.locator('#orderSearch').fill('Test Customer');
    check('Siparişler müşteri adına göre aranabilir', await page.locator('#orderList .order-row').count() === 1);

    console.log('G-code ayrıştırma');
    const prusa = await page.evaluate(() => window.Umt3D.parseGcode(
      '; filament used [g] = 12.34, 5.66\n; estimated printing time (normal mode) = 1h 2m 3s', 1.24));
    check('PrusaSlicer gramajı toplanır (12.34 + 5.66)', near(prusa.weightG, 18, 0.001), prusa.weightG);
    check('PrusaSlicer süresi dakikaya çevrilir (1s 2dk 3sn ≈ 62)', prusa.minutes === 62, prusa.minutes);

    const cura = await page.evaluate(() => window.Umt3D.parseGcode(';Filament weight = 20.5\n;TIME:3600', 1.24));
    check('Cura gramajı okunur', near(cura.weightG, 20.5, 0.001), cura.weightG);
    check('Cura TIME (saniye) dakikaya çevrilir', cura.minutes === 60, cura.minutes);

    const empty = await page.evaluate(() => window.Umt3D.parseGcode('G28\nG1 X10 Y10', 1.24));
    check('Bilinmeyen dosyada değerler boş döner', empty.weightG === null && empty.minutes === null, empty);

    console.log('Süre ve uzunluk yardımcıları');
    const dur = await page.evaluate(() => window.Umt3D.parseDurationToMinutes('2d 1h'));
    check('"2d 1h" = 2940 dakika', dur === 2940, dur);
    const g = await page.evaluate(() => window.Umt3D.lengthToGrams(1000, 1.75, 1.24));
    check('1000 mm 1,75 mm PLA ≈ 2,98 g', near(g, 2.98, 0.02), g);

    console.log('Fiyat listesi');
    await page.evaluate(() => localStorage.setItem('umt3d_prices_v1', JSON.stringify({'f:pla': 999})));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const overridden = await page.evaluate(() => window.Umt3D.MATERIALS.find(m => m.id === 'pla').price);
    check('Kullanıcı fiyatı uygulanır (999)', overridden === 999, overridden);
    await page.evaluate(() => localStorage.removeItem('umt3d_prices_v1'));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.Umt3D !== undefined);
    const reset = await page.evaluate(() => window.Umt3D.MATERIALS.find(m => m.id === 'pla').price);
    check('Fiyat sıfırlanınca varsayılana döner (650)', reset === 650, reset);

    console.log('Yedekleme');
    await page.evaluate(() => localStorage.setItem('umt3d_batch_v1', JSON.stringify([{name:'Test', qty:2, unit:100}])));
    const backup = await page.evaluate(() => window.Umt3D.exportBackupJSON());
    check('Yedek geçerli JSON ve uygulama imzası taşır', JSON.parse(backup).app === 'umt3d-studio');
    check('Yedek atölye profillerini içerir', !!JSON.parse(backup).data.umt3d_workshops_v1);
    check('Yedek siparişleri ve makara stoklarını içerir',
      !!JSON.parse(backup).data.umt3d_orders_v1 && !!JSON.parse(backup).data.umt3d_spools_v1);
    await page.evaluate(() => localStorage.removeItem('umt3d_batch_v1'));
    await page.evaluate(() => localStorage.removeItem('umt3d_orders_v1'));
    const restored = await page.evaluate((b) => window.Umt3D.importBackupJSON(b), backup);
    const batchBack = await page.evaluate(() => localStorage.getItem('umt3d_batch_v1'));
    check('Yedekten geri yükleme toplu listeyi geri getirir', restored >= 1 && batchBack && JSON.parse(batchBack)[0].name === 'Test', batchBack);
    const ordersBack = await page.evaluate(() => localStorage.getItem('umt3d_orders_v1'));
    check('Yedekten geri yükleme siparişleri geri getirir', JSON.parse(ordersBack)[0].status === 'completed');
    let rejected = false;
    try{ await page.evaluate(() => window.Umt3D.importBackupJSON('{"app":"baska","data":{}}')); }catch(e){ rejected = true; }
    check('Başka uygulamanın dosyası reddedilir', rejected);
    await page.evaluate(() => localStorage.removeItem('umt3d_batch_v1'));
    check('İlk yedekleme hatırlatması gösterilir', (await page.locator('#backupMsg').innerText()).includes('düzenli olarak yedek indir'));
    await page.locator('#backupExport').click();
    check('Yedek indirme hatırlatma tarihini kaydeder',
      !!(await page.evaluate(() => localStorage.getItem('umt3d_backup_last_exported_v1'))));

    console.log('CSV dışa aktarım');
    const csv = await page.evaluate(() => window.Umt3D.toCsv([['Parça','Tutar'],['Kutu; büyük','1,5'],['Say "x"','2']]));
    check('CSV BOM ile başlar', csv.charCodeAt(0) === 0xFEFF);
    check('CSV noktalı virgül ayırıcı kullanır', csv.includes('Parça;Tutar'));
    check('CSV içindeki ; ve " alanları kaçırılır', csv.includes('"Kutu; büyük"') && csv.includes('"Say ""x"""'), csv);

    console.log('Sayfa iskeleti ve erişilebilirlik');
    for (const f of ['index.html','calculator.html','faq.html','privacy.html','blog.html','oneri.html','hakkinda.html','iletisim.html','kosullar.html','yazi-gcode-nasil-okunur.html','404.html']){
      await page.goto(BASE + '/' + f, { waitUntil: 'load' });
      const info = await page.evaluate(() => ({
        skip: !!document.querySelector('.skip-link'),
        main: !!document.getElementById('main'),
        canonical: !!document.querySelector('link[rel="canonical"]'),
        og: !!document.querySelector('meta[property="og:title"]'),
        unlabeledThemeBtn: [...document.querySelectorAll('.theme-toggle button')].filter(b => !b.getAttribute('aria-label')).length
      }));
      check(`${f}: atlama bağlantısı + hedef`, info.skip && info.main, info);
      check(`${f}: canonical ve Open Graph`, info.canonical && info.og);
      check(`${f}: tema düğmeleri etiketli`, info.unlabeledThemeBtn === 0, info.unlabeledThemeBtn);
    }
    await page.setViewportSize({width:390, height:844});
    await page.goto(BASE + '/index.html', { waitUntil: 'load' });
    const mobile = await page.evaluate(() => {
      const hint = document.querySelector('.install-hint');
      const main = document.querySelector('main');
      return {
        burger: getComputedStyle(document.querySelector('.nav-burger')).display !== 'none',
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        hintInFlow: !!hint && hint.getBoundingClientRect().bottom <= main.getBoundingClientRect().top
      };
    });
    check('Mobil gezinme ve içerik taşması kontrolü', mobile.burger && !mobile.overflow, mobile);
    check('Ana ekrana ekleme bildirimi içeriği örtmez', mobile.hintInFlow, mobile);
    await page.goto(BASE + '/calculator.html', { waitUntil: 'load' });
    const mobileCalculator = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      profilePanel: getComputedStyle(document.querySelector('.workshop-panel')).display !== 'none'
    }));
    check('Hesaplayıcı mobil ekranda yatay taşma yapmaz',
      !mobileCalculator.overflow && mobileCalculator.profilePanel, mobileCalculator);
    check('Sayfa hatası yok (son sayfa)', errors.length === 0, errors);
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(`\n${passes} geçti, ${failures} başarısız`);
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
