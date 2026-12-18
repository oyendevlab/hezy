import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { PUSH_PAUSED } from "../src/lib/push-paused";
import {
  KLANG,
  OFFICIAL_SHAH_ALAM,
  SHAH_ALAM,
  expect,
  fakeReading,
  seedLocation,
  test,
} from "./fixtures";

/** Pilih profil kesihatan melalui helaian Profil di Tetapan (v0.7.8). */
async function chooseProfile(page: Page, name: string) {
  await page.getByRole("button", { name: /^Profil kesihatan:/ }).click();
  await page.getByTestId("profile-sheet").getByRole("radio", { name }).check();
  await expect(page.getByTestId("profile-sheet")).toHaveCount(0);
}

/** Suis lapisan peta dalam helaian Lapisan (v0.7.7); buka helaian jika belum terbuka. */
async function layerSwitch(page: Page, name: string) {
  const sheet = page.getByTestId("layers-sheet");
  if (!(await sheet.isVisible())) {
    await page.getByRole("button", { name: /^Lapisan peta/ }).click();
    await expect(sheet).toBeVisible();
  }
  return sheet.getByRole("switch", { name });
}

test.describe("aliran utama", () => {
  test("log ralat: terima laporan sah, tolak input rosak", async ({
    request,
  }) => {
    // Jangan cemari log production dengan laporan ujian.
    if (!process.env.E2E_BASE_URL) {
      const ok = await request.post("/api/log", {
        data: {
          kind: "error",
          message: "TypeError: ujian E2E",
          path: "/trend",
        },
      });
      expect(ok.status()).toBe(204);
    }
    expect(
      (await request.post("/api/log", { data: { message: "" } })).status(),
    ).toBe(400);
    expect(
      (
        await request.post("/api/log", {
          data: { message: "x".repeat(5000) },
        })
      ).status(),
    ).toBe(413);
    expect(
      (await request.get("/api/log/summary")).status(),
    ).toBeGreaterThanOrEqual(401);
  });

  test("penilaian ketepatan memerlukan rahsia", async ({ request }) => {
    const res = await request.get("/api/accuracy/run");
    expect([401, 503]).toContain(res.status());
  });

  test("pengumpul sejarah memerlukan rahsia", async ({ request }) => {
    const res = await request.get("/api/history/collect?back=0");
    expect([401, 503]).toContain(res.status());
  });

  test("pengguna baharu: skrin alu-aluan, satu ketikan cip bandar → IPU", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Semak jerebu di kawasan anda" }),
    ).toBeVisible();
    // Navigasi disembunyikan sehingga lokasi dipilih.
    await expect(
      page
        .getByRole("navigation", { name: "Navigasi utama" })
        .filter({ visible: true }),
    ).toHaveCount(0);
    // Jalur "Malaysia sekarang" dijana di pelayan daripada data APIMS sebenar (jika tersedia).
    const national = page.getByTestId("national-summary");
    if (await national.count())
      await expect(national).toContainText(/Tertinggi.*Terendah/);
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);

    await page.getByRole("button", { name: "Shah Alam" }).click();
    await expect(
      page.getByRole("heading", { name: "IPU 156, Tidak Sihat" }),
    ).toBeVisible();
    // Perubahan 3 jam dalam ⓘ sumber sejak v0.8.12, bukan di kad.
    await expect(page.getByText(/berbanding 3 jam lalu/)).toHaveCount(0);
    await page
      .getByRole("button", { name: "Butiran sumber bacaan" })
      .filter({ visible: true })
      .click();
    await expect(
      page
        .getByRole("dialog", { name: "Sumber bacaan" })
        .getByText("Naik 12 berbanding 3 jam lalu"),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page
        .getByRole("navigation", { name: "Navigasi utama" })
        .filter({ visible: true }),
    ).toHaveCount(1);
  });

  test("pengguna baharu: carian kawasan dari skrin alu-aluan", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByLabel("Cari kawasan atau negeri").fill("klang");
    await page
      .getByRole("button", { name: /^Klang/ })
      .first()
      .click();
    await expect(
      page.locator("h1[data-ipu-headline]").filter({ visible: true }),
    ).toBeVisible();
  });

  test("skrin alu-aluan: togol BM/EN kekal selepas lokasi dipilih", async ({
    page,
  }) => {
    await page.goto("/");
    const group = page.getByRole("group", { name: "Bahasa" });
    await expect(
      group.getByRole("button", { name: "Bahasa Melayu" }),
    ).toHaveAttribute("aria-pressed", "true");
    await group.getByRole("button", { name: "English" }).click();
    await expect(
      page.getByRole("heading", { name: "Check the haze where you are" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.getByRole("button", { name: "Shah Alam" }).click();
    await expect(
      page.getByText("AIR POLLUTANT INDEX").filter({ visible: true }),
    ).toBeVisible();
  });

  test("pengguna sedia ada (ada lokasi) terus ke Utama, tiada skrin alu-aluan", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/");
    await expect(
      page.locator("h1[data-ipu-headline]").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Semak jerebu di kawasan anda" }),
    ).toBeHidden();
    await expect(page.locator("html")).not.toHaveAttribute("data-welcome", "");
  });

  test("skala IPU: ⓘ berdenyut sekali, helaian dengan tahap semasa ditanda", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/");
    const button = page
      .getByTestId("ipu-scale-button")
      .filter({ visible: true });
    // Lawatan pertama: ikon ⓘ berdenyut (tiada teks petunjuk).
    await expect(button.locator('[data-pulse="true"]')).toHaveCount(1);
    await expect(page.getByText("Apa maksud nombor ini?")).toHaveCount(0);
    await button.click();
    const sheet = page.getByRole("dialog", { name: "Skala IPU" });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[aria-current="true"]')).toContainText(
      "Tidak Sihat",
    );
    await expect(sheet.locator('[aria-current="true"]')).toContainText("ANDA");
    const axe = await new AxeBuilder({ page })
      .include('[data-testid="ipu-scale-sheet"]')
      .analyze();
    expect(axe.violations).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    // Denyutan tidak diulang selepas pil diketik.
    await page.reload();
    await expect(
      page.locator("h1[data-ipu-headline]").filter({ visible: true }),
    ).toBeVisible();
    await expect(page.locator('[data-pulse="true"]')).toHaveCount(0);
  });

  test("kad amaran muncul bila IPU > 100; Nanti menyembunyikannya", async ({
    page,
  }) => {
    test.skip(
      !!process.env.E2E_BASE_URL || PUSH_PAUSED,
      "Kunci VAPID ujian hanya dalam binaan tempatan; dilangkau bila notifikasi dihentikan",
    );
    await seedLocation(page);
    await page.goto("/");
    const card = page.getByTestId("alert-card").filter({ visible: true });
    await expect(card).toContainText("Mahu diberitahu bila jerebu teruk?");
    await card.getByRole("button", { name: "Nanti" }).click();
    await expect(page.getByTestId("alert-card")).toHaveCount(0);
    await page.reload();
    await expect(
      page.locator("h1[data-ipu-headline]").filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByTestId("alert-card")).toHaveCount(0);
  });

  test("trend memaparkan masa terbaik untuk keluar", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/trend");
    await expect(page.getByText("MASA TERBAIK UNTUK KELUAR")).toBeVisible();
    await expect(page.getByText("8 – 10 PM")).toBeVisible();
    await expect(
      page.getByRole("slider", { name: "Graf IPU hari ini, jam demi jam" }),
    ).toBeVisible();
    // Ramalan per jam: 24 jam dengan IPU, cuaca dan angin.
    await expect(
      page.getByRole("heading", { name: "Ramalan per jam" }),
    ).toBeVisible();
    await expect(page.getByTestId("hourly-strip").locator("li")).toHaveCount(
      24,
    );
    // Ramalan harian: Hari ini + 2 hari, togol 5 hari, ketik untuk puncak.
    await expect(
      page.getByRole("heading", { name: "Ramalan harian" }),
    ).toBeVisible();
    const daily = page.getByTestId("daily-forecast");
    await expect(daily.locator("li")).toHaveCount(3);
    await expect(daily).toContainText("Hari ini");
    await expect(daily).toContainText("Esok");
    // Hari ke-3 "Lusa"; lajur peluang hujan Open-Meteo dibuang (v0.8.9).
    await expect(daily).toContainText("Lusa");
    await expect(daily).not.toContainText("90%");
    await page.getByRole("button", { name: "5 hari" }).click();
    await expect(daily.locator("li")).toHaveCount(5);
    await daily.getByRole("button", { name: /Esok/ }).click();
    await expect(daily).toContainText("Puncak ~150 · Tidak Sihat");
    await expect(page.getByText("PURATA RAMALAN HARI INI")).toBeVisible();
    // Kelembapan dan ⓘ ramalan harian.
    await expect(daily).toContainText("%");
    await page.getByRole("button", { name: "Tentang ramalan harian" }).click();
    await expect(page.getByTestId("info-daily")).toContainText(
      "Purata kelembapan udara",
    );
  });

  test("ramalan per jam: rangka semasa bacaan lama (tanpa data per jam)", async ({
    page,
  }) => {
    await seedLocation(page);
    const reading = fakeReading();
    // Bacaan versi lama dalam cache: tiada `hourly` atau `weatherDays`.
    const { hourly: _h, weatherDays: _w, ...old } = reading;
    await page.route("**/api/aqi?**", (route) => route.fulfill({ json: old }));
    await page.goto("/trend");
    const strip = page.getByTestId("hourly-strip");
    await expect(strip).toHaveAttribute("data-state", "loading");
    await expect(strip.locator("li")).toHaveCount(6);
    await expect(
      page.getByRole("heading", { name: "Ramalan per jam" }),
    ).toBeVisible();
  });

  test("graf trend boleh dileret dan dikawal dengan papan kekunci", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/trend");
    const chart = page.getByRole("slider", {
      name: "Graf IPU hari ini, jam demi jam",
    });
    // Lalai: jam semasa (10 AM). Tanpa bacaan rasmi: purata 24 jam model (150), sama seperti
    // "Kini" dalam ramalan per jam (v0.8.7), bukan IPU sejam (156).
    await expect(chart).toHaveAttribute(
      "aria-valuetext",
      "10 AM: IPU 150, Tidak Sihat · Anggaran model",
    );
    await expect(page.getByText("KINI", { exact: true })).toBeVisible();

    await chart.focus();
    await page.keyboard.press("ArrowRight");
    await expect(chart).toHaveAttribute(
      "aria-valuetext",
      "11 AM: IPU 160, Tidak Sihat · Ramalan model",
    );
    await page.keyboard.press("End");
    await expect(chart).toHaveAttribute("aria-valuetext", /^11 PM: IPU 80/);

    // Fokus beralih → kembali ke jam semasa.
    await chart.blur();
    await expect(chart).toHaveAttribute("aria-valuetext", /^10 AM/);

    // Tekan dan seret ke hujung kiri → 12 AM; lepas → kembali ke jam semasa.
    const box = (await chart.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 3, y, { steps: 5 });
    // Jam lepas tanpa rasmi: purata 24 jam model (unit JAS), bukan IPU sejam (70).
    await expect(chart).toHaveAttribute("aria-valuetext", /^12 AM: IPU 150/);
    await expect(page.getByText("JAM LAIN", { exact: true })).toBeVisible();
    await page.mouse.up();
    await expect(chart).toHaveAttribute("aria-valuetext", /^10 AM/);
    await expect(page.getByText("KINI", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Kembali ke jam semasa" }),
    ).toHaveCount(0);
  });

  test("menambah dan membuang lokasi kegemaran", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Senarai" }).click();
    await page
      .getByRole("button", { name: "+ Tambah lokasi kegemaran" })
      .click();
    await page.getByLabel("Cari kawasan atau negeri").fill("kuching");
    await page.getByRole("button", { name: /Kuching/ }).click();

    await expect(page.getByText("KEGEMARAN (1/5)")).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "Senarai" }).click();
    await expect(page.getByText("KEGEMARAN (1/5)")).toBeVisible();

    await page
      .getByRole("button", { name: "Buang Kuching daripada kegemaran" })
      .click();
    await expect(page.getByText("KEGEMARAN (0/5)")).toBeVisible();
  });

  test("profil kesihatan mengubah nasihat", async ({ page, isMobile }) => {
    test.skip(isMobile, "Kad nasihat penuh hanya pada desktop");
    await seedLocation(page);
    await page.goto("/tetapan");
    await chooseProfile(page, "Asma / paru-paru");
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Nasihat · Asma / paru-paru" }),
    ).toBeVisible();
    await expect(
      page
        .getByText("Hadkan aktiviti luar dan sentiasa bawa inhaler")
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  });

  test("tema gelap kekal selepas muat semula tanpa kelipan", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/tetapan");
    await page.getByText("Gelap", { exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });

  test("ralat API dipaparkan dengan butang cuba lagi", async ({ page }) => {
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({
        status: 502,
        json: {
          error: "Data kualiti udara tidak dapat diambil. Cuba lagi sebentar.",
        },
      }),
    );
    await page.goto("/trend");
    await expect(
      page.getByText("Data kualiti udara tidak dapat diambil.", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Cuba lagi" })).toBeVisible();
  });
});

test.describe("pengepala tetap", () => {
  test("kekal di atas semasa menatal dan memaparkan IPU ringkas", async ({
    page,
    isMobile,
  }) => {
    await seedLocation(page);
    // Skrin pendek supaya nombor IPU besar boleh ditatal keluar.
    await page.setViewportSize(
      isMobile ? { width: 412, height: 380 } : { width: 1280, height: 520 },
    );
    await page.goto("/");
    const header = page.getByTestId("home-header").filter({ visible: true });
    await expect(header).toHaveAttribute("data-compact", "false");
    await expect(
      page.getByRole("heading", { name: /^IPU 156/ }).filter({ visible: true }),
    ).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect(header).toHaveAttribute("data-compact", "true");
    const box = (await header.boundingBox())!;
    expect(box.y).toBeLessThanOrEqual(1);
    await expect(
      header.getByRole("button", { name: /Shah Alam — tukar lokasi/ }),
    ).toBeVisible();
  });
});

test.describe("kedudukan kad putih", () => {
  test("rehat: kandungan muat di atas navigasi; tolak ke atas melantun kembali", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Kad putih elastik untuk telefon");
    await seedLocation(page);
    // Susun atur asas: kad amaran (pada saat relevan) sudah ditutup.
    await page.addInitScript(() => {
      localStorage.setItem("hezy:kad-amaran", String(Date.now()));
    });
    await page.goto("/");
    const link = page.getByRole("link", { name: "Lihat trend jam demi jam" });
    await expect(link).toBeVisible();
    const card = page.getByTestId("elastic-card");
    const navTop = await page
      .locator("[data-bottom-nav]")
      .evaluate((el) => el.getBoundingClientRect().top);
    const linkBottom = await link.evaluate(
      (el) => el.getBoundingClientRect().bottom,
    );
    expect(linkBottom).toBeLessThanOrEqual(navTop);
    expect(navTop - linkBottom).toBeLessThan(40);

    // Kandungan muat: halaman tidak boleh ditatal (tiada kedudukan "tersangkut" di atas).
    await page.evaluate(() => window.scrollTo(0, 5000));
    expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(1);

    // Tolak ke atas: kad naik dengan rintangan, kemudian melantun kembali.
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x: 200, y }],
      });
    const offset = () =>
      card.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
    await touch("touchStart", 600);
    for (let y = 580; y >= 300; y -= 20) await touch("touchMove", y);
    const pushed = await offset();
    expect(pushed).toBeLessThan(-40);
    expect(pushed).toBeGreaterThanOrEqual(-110);
    await touch("touchEnd");
    await expect.poll(offset).toBeCloseTo(0, 0);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(1);
  });

  test("kandungan panjang: boleh ditatal hingga kandungan terakhir di atas navigasi", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Kad putih elastik untuk telefon");
    await page.setViewportSize({ width: 390, height: 560 });
    await seedLocation(page);
    await page.goto("/");
    const link = page.getByRole("link", { name: "Lihat trend jam demi jam" });
    await expect(link).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, 5000));
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(10);
    const navTop = await page
      .locator("[data-bottom-nav]")
      .evaluate((el) => el.getBoundingClientRect().top);
    const linkBottom = await link.evaluate(
      (el) => el.getBoundingClientRect().bottom,
    );
    expect(linkBottom).toBeLessThanOrEqual(navTop);
    expect(navTop - linkBottom).toBeLessThan(40);
  });
});

test.describe("langit penuh", () => {
  test("kepala langit di Trend/Lokasi/Tetapan, jalur di halaman lain, tiada di Utama", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Jalur langit untuk telefon");
    // Skrin alu-aluan (pengguna baharu): langitnya sendiri mengisi bar status.
    await page.goto("/");
    await expect(page.locator("[data-welcome-screen]")).toBeVisible();
    await expect(page.locator(".status-strip")).toBeHidden();
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: fakeReading(OFFICIAL_SHAH_ALAM) }),
    );
    // Trend, Lokasi, Tetapan: kepala langit (warna tahap) dengan kandungan dalam kad.
    for (const path of ["/trend", "/lokasi", "/tetapan"]) {
      await page.goto(path);
      const header = page.getByTestId("sky-header");
      await expect(header).toBeVisible();
      // IPU 172: Tidak Sihat.
      await expect(header).toHaveAttribute("data-category", "tidak-sihat");
      await expect(page.getByTestId("page-sky")).toBeHidden();
      const top = await header.evaluate((el) => el.getBoundingClientRect().top);
      expect(top).toBeLessThanOrEqual(1);
    }
    // Jalur bar status: tersembunyi di atas langit, muncul bila ditatal.
    const strip = page.locator(".sky-header-strip");
    await expect(strip).toHaveCSS("opacity", "0");
    await page.mouse.wheel(0, 600);
    await expect(strip).toHaveCSS("opacity", "1");
    // Halaman lain: jalur langit pendek.
    await page.goto("/negeri/selangor");
    const sky = page.getByTestId("page-sky");
    await expect(sky).toBeVisible();
    await expect
      .poll(() => sky.evaluate((el) => getComputedStyle(el).backgroundImage))
      .toContain("rgb(231, 212, 164)");
    await page.goto("/");
    await expect(page.getByTestId("elastic-card")).toBeVisible();
    // Tersembunyi walaupun dirender (production: usePathname dalam susun atur tidak boleh dipercayai).
    await expect(page.getByTestId("page-sky")).toBeHidden();
    await expect(page.locator(".status-strip")).toBeHidden();
  });
});

test.describe("helaian bawah", () => {
  test("tarik ke bawah menutup helaian; tarikan pendek melantun kembali", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Gerak isyarat sentuh untuk telefon");
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: fakeReading(OFFICIAL_SHAH_ALAM) }),
    );
    await page.goto("/");
    await page
      .getByRole("button", { name: "Butiran sumber bacaan" })
      .filter({ visible: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "Sumber bacaan" });
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId("sheet-grabber")).toBeVisible();
    const box = (await sheet.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x: 200, y }],
      });
    const offset = () =>
      sheet.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
    // Tarikan pendek: kembali ke tempat asal.
    const top = box.y + 20;
    await touch("touchStart", top);
    for (let d = 10; d <= 60; d += 10) await touch("touchMove", top + d);
    expect(await offset()).toBeGreaterThan(40);
    await touch("touchEnd");
    await expect.poll(offset).toBeCloseTo(0, 0);
    await expect(sheet).toBeVisible();
    // Tarikan panjang: helaian meluncur turun dan ditutup.
    await touch("touchStart", top);
    for (let d = 20; d <= 200; d += 20) await touch("touchMove", top + d);
    await touch("touchEnd");
    await expect(sheet).toHaveAttribute("data-state", "closing");
    await expect(sheet).toHaveCount(0);
  });
});

test.describe("butang lihat trend", () => {
  test("kad graf mini membawa ke Trend (telefon)", async ({
    page,
    isMobile,
  }) => {
    test.skip(
      !isMobile,
      "Kad Lihat trend untuk telefon; desktop ada graf penuh",
    );
    await seedLocation(page);
    await page.goto("/");
    const link = page.getByRole("link", { name: "Lihat trend jam demi jam" });
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(page).toHaveURL(/\/trend$/);
  });
});

test.describe("langit hidup", () => {
  test("Utama memaparkan langit WebGL (tiada menara KL)", async ({ page }) => {
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({
        json: {
          ...fakeReading(OFFICIAL_SHAH_ALAM),
          weather: {
            time: "2026-10-11T10:00",
            temperature: 31,
            code: 2,
            cloud: 40,
            visibilityKm: 6,
            isDay: true,
            precipitation: 0,
            sunrise: "2026-10-11T06:57",
            sunset: "2026-10-11T19:01",
          },
        },
      }),
    );
    await page.goto("/");
    const sky = page.getByTestId("sky").filter({ visible: true });
    await expect(sky).toHaveCount(1);
    // Satu konteks WebGL sahaja (telefon atau panorama desktop).
    await expect(page.getByTestId("sky")).toHaveCount(1);
    await expect(sky).toHaveClass(/opacity-100/);

    // Kad bacaan: label IPU, sumber, cuaca (jerebu diutamakan bila IPU > 100).
    await expect(
      page.getByText("Rasmi · APIMS").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Cuaca: 31°, Berjerebu" }).filter({
        visible: true,
      }),
    ).toBeVisible();
  });
});

test.describe("pintasan dan lencana", () => {
  test("Lokasi: Peta dahulu (tab kiri), Senarai melalui #senarai", async ({
    page,
  }) => {
    await seedLocation(page, [SHAH_ALAM]);
    await page.goto("/lokasi");
    const tabs = page.getByRole("tab");
    await expect(tabs).toHaveText(["Peta", "Senarai"]);
    await expect(page.getByRole("tab", { name: "Peta" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      page.getByRole("region", { name: "Peta stesen APIMS" }),
    ).toBeVisible();

    await page.goto("/lokasi#senarai");
    await page.reload();
    await expect(page.getByRole("tab", { name: "Senarai" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Kegemaran yang sama dengan lokasi semasa ditanda "SEMASA".
    await expect(page.getByText("SEMASA", { exact: true })).toHaveCount(1);
  });

  test("menu lokasi: tukar ke kegemaran, Escape, dan Tambah bandar", async ({
    page,
  }) => {
    await seedLocation(page, [SHAH_ALAM, KLANG]);
    await page.goto("/");
    const chip = page
      .getByRole("button", { name: /Shah Alam — tukar lokasi/ })
      .first();
    await chip.click();
    const menu = page.getByRole("dialog", { name: "TUKAR LOKASI" });
    await expect(menu).toBeVisible();
    // Lokasi semasa ditanda; kegemaran yang sama tidak diulang.
    await expect(menu.getByRole("button", { name: /Shah Alam/ })).toHaveCount(
      1,
    );
    await expect(menu.getByRole("button", { name: /Shah Alam/ })).toBeFocused();
    const axe = await new AxeBuilder({ page })
      .include("[data-testid=location-menu]")
      .analyze();
    expect(axe.violations).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(chip).toBeFocused();

    await chip.click();
    await menu.getByRole("button", { name: /Klang/ }).click();
    await expect(menu).toBeHidden();
    await expect(
      page.getByRole("button", { name: /Klang — tukar lokasi/ }).first(),
    ).toBeVisible();

    await page
      .getByRole("button", { name: /Klang — tukar lokasi/ })
      .first()
      .click();
    await menu.getByRole("button", { name: "Tambah bandar" }).click();
    await expect(page).toHaveURL(/\/lokasi#tambah$/);
    await expect(page.getByRole("tab", { name: "Senarai" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("Trend: cip lokasi membuka menu yang sama", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/trend");
    await page
      .getByRole("button", { name: /Shah Alam — tukar lokasi/ })
      .click();
    const menu = page.getByRole("dialog", { name: "TUKAR LOKASI" });
    await expect(menu.getByText("Tiada lokasi kegemaran lagi.")).toBeVisible();
    await expect(
      menu.getByRole("button", { name: "Guna lokasi saya" }),
    ).toBeVisible();
  });

  test("lencana ikon menunjukkan IPU semasa (Nombor pada ikon)", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const calls: (number | null)[] = [];
      (window as unknown as { badgeCalls: typeof calls }).badgeCalls = calls;
      Object.assign(navigator, {
        setAppBadge: async (n: number) => void calls.push(n),
        clearAppBadge: async () => void calls.push(null),
      });
    });
    await seedLocation(page);
    await page.goto("/");
    // Bacaan tiruan: IPU 156 > ambang lalai 100.
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { badgeCalls: unknown[] }).badgeCalls,
        ),
      )
      .toEqual([156]);
  });
});

test.describe("rutin amaran", () => {
  test("notifikasi dihentikan: togol disorok dan mesej dipaparkan", async ({
    page,
    request,
  }) => {
    test.skip(!PUSH_PAUSED, "Hanya bila notifikasi dihentikan");
    await seedLocation(page);
    await page.goto("/tetapan");
    const paused = page.getByTestId("push-paused");
    await expect(paused).toContainText("Notifikasi");
    await expect(paused).toContainText("Dihentikan buat sementara");
    await expect(
      page.getByRole("switch", { name: /Banner notifikasi/ }),
    ).toHaveCount(0);
    const res = await request.post("/api/push/subscribe", { data: {} });
    expect(res.status()).toBe(503);
    // Kad "Mahu diberitahu?" di Utama juga tidak dipaparkan.
    await page.goto("/");
    await expect(
      page.locator("h1[data-ipu-headline]").filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByTestId("alert-card")).toHaveCount(0);
  });

  test("butang notifikasi ujian: dihantar, kemudian had kadar", async ({
    page,
  }) => {
    test.skip(
      !!process.env.E2E_BASE_URL || PUSH_PAUSED,
      "Kunci VAPID ujian hanya dalam binaan tempatan; dilangkau bila notifikasi dihentikan",
    );
    await seedLocation(page);
    // Peranti sudah melanggan (langganan rekaan).
    await page.addInitScript(() => {
      const subscription = { endpoint: "https://push.example/hezy-ujian" };
      const registration = {
        pushManager: { getSubscription: async () => subscription },
      };
      Object.defineProperty(navigator.serviceWorker, "getRegistration", {
        value: async () => registration,
      });
    });
    const bodies: unknown[] = [];
    await page.route("**/api/push/test", async (route) => {
      bodies.push(route.request().postDataJSON());
      await route.fulfill(
        bodies.length === 1
          ? { json: { ok: true } }
          : {
              status: 429,
              json: { error: "Tunggu", retryAfter: 42 },
            },
      );
    });
    await page.goto("/tetapan");
    const button = page.getByRole("button", {
      name: "Hantar notifikasi ujian",
    });
    await expect(button).toBeVisible();
    await button.click();
    await expect(
      page.getByText(
        "Dihantar. Notifikasi sepatutnya muncul dalam beberapa saat.",
      ),
    ).toBeVisible();
    expect(bodies[0]).toEqual({ endpoint: "https://push.example/hezy-ujian" });
    await button.click();
    await expect(
      page.getByText("Tunggu 42 saat sebelum menghantar lagi."),
    ).toBeVisible();
    // Status amaran tidak berubah.
    await expect(
      page.getByRole("switch", { name: /Banner notifikasi/ }),
    ).toBeChecked();
  });

  test("API notifikasi ujian menolak endpoint tidak sah", async ({
    request,
  }) => {
    const res = await request.post("/api/push/test", {
      data: { endpoint: "http://bukan-https.example" },
    });
    // 503 bila kunci VAPID peribadi tiada (binaan tempatan), 400 di production.
    expect([400, 503]).toContain(res.status());
  });

  test("ringkasan pagi, amaran awal dan waktu senyap disimpan", async ({
    page,
  }) => {
    test.skip(
      !!process.env.E2E_BASE_URL || PUSH_PAUSED,
      "Kunci VAPID ujian hanya dalam binaan tempatan; dilangkau bila notifikasi dihentikan",
    );
    await seedLocation(page);
    // Peranti sudah melanggan (langganan rekaan): pilihan banner dipaparkan.
    await page.addInitScript(() => {
      const subscription = { endpoint: "https://push.example/hezy-ujian" };
      const registration = {
        pushManager: { getSubscription: async () => subscription },
      };
      Object.defineProperty(navigator.serviceWorker, "getRegistration", {
        value: async () => registration,
      });
    });
    await page.goto("/tetapan");
    const morning = page.getByRole("radio", { name: "+ Ringkasan 7 AM" });
    const early = page.getByRole("switch", { name: /Amaran awal/ });
    await expect(
      page.getByRole("radio", { name: "Amaran sahaja" }),
    ).toBeChecked();
    await expect(early).toBeChecked();
    await expect(page.getByRole("switch", { name: /Lonjakan/ })).toBeChecked();
    await expect(page.getByTestId("alert-settings")).toBeVisible();

    await morning.check();
    await early.uncheck();
    const quietButton = page.getByRole("button", { name: /Waktu senyap/ });
    await quietButton.click();
    const sheet = page.getByTestId("quiet-sheet");
    await sheet
      .getByRole("combobox", { name: "Waktu senyap bermula" })
      .selectOption("22");
    await sheet
      .getByRole("combobox", { name: "Waktu senyap tamat" })
      .selectOption("7");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(quietButton).toContainText("10 PM – 7 AM");

    await page.reload();
    await expect(morning).toBeChecked();
    await expect(early).not.toBeChecked();
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("hezy:prefs:v1") ?? "{}"),
    );
    expect(saved).toMatchObject({
      morningSummary: true,
      forecastAlert: false,
      expectedAlert: false,
      quietHours: { start: 22, end: 7 },
    });

    await quietButton.click();
    await sheet
      .getByRole("switch", { name: /Hidupkan waktu senyap/ })
      .uncheck();
    await expect(
      sheet.getByRole("combobox", { name: "Waktu senyap bermula" }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(quietButton).toContainText("Mati");
  });

  test("Tetapan v0.7.8: amaran dimalapkan tanpa banner; ⓘ dan padam data", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/tetapan");
    // Belum melanggan: tetapan amaran tidak dipaparkan (v0.7.13).
    await expect(page.getByTestId("alert-settings")).toHaveCount(0);
    await page
      .getByRole("button", { name: "Tentang nombor IPU pada ikon" })
      .click();
    await expect(page.getByTestId("info-badge")).toContainText("Android");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Tentang data Hezy" }).click();
    await expect(page.getByTestId("info-data")).toContainText("Luar talian");
    await page.keyboard.press("Escape");
    // Nombor pada ikon: pilihan disimpan.
    const badge = page.getByRole("switch", { name: /Nombor pada ikon/ });
    await expect(badge).toBeChecked();
    await badge.uncheck();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .exclude("[data-testid=alert-settings]")
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);

    // Padam data: helaian pengesahan (bukan dialog pelayar); Batal tidak memadam.
    await page
      .getByRole("button", { name: "Padam data di peranti ini" })
      .click();
    const sheet = page.getByTestId("clear-sheet");
    await sheet.getByRole("button", { name: "Batal" }).click();
    await expect(sheet).toHaveCount(0);
    expect(
      await page.evaluate(() => localStorage.getItem("hezy:prefs:v1")),
    ).toContain("Shah Alam");
    await page
      .getByRole("button", { name: "Padam data di peranti ini" })
      .click();
    await sheet.getByRole("button", { name: "Padam", exact: true }).click();
    await expect(sheet).toHaveCount(0);
    expect(
      await page.evaluate(() => localStorage.getItem("hezy:prefs:v1") ?? ""),
    ).not.toContain("Shah Alam");
  });
});

test.describe("arah angin", () => {
  test("Utama dan peta memaparkan angin dan asal jerebu", async ({ page }) => {
    const reading = {
      ...fakeReading(OFFICIAL_SHAH_ALAM),
      wind: {
        direction: 225,
        speed: 18,
        compass: "barat-daya",
        source: "sumatera",
        hotspots: 1234,
      },
    };
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: reading }),
    );
    await page.goto("/");
    await expect(
      page
        .getByText("Angin dari barat daya (arah Sumatera) · 18 km/j")
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(
      page
        .getByText("titik panas di hulu angin · 2 hari", { exact: false })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    await expect(
      page.getByText("Angin dari barat daya (arah Sumatera) · 18 km/j"),
    ).toBeVisible();
    const fires = await layerSwitch(page, "Titik panas (3)");
    await expect(fires).toBeChecked();
    await expect(
      page.locator(".leaflet-container canvas:not(.hezy-wind):not(.hezy-heat)"),
    ).toHaveCount(1);
    await fires.uncheck();
    await expect(
      page.locator(".leaflet-container canvas:not(.hezy-wind):not(.hezy-heat)"),
    ).toHaveCount(0);
  });
});

test.describe("kongsi imej kad", () => {
  test("helaian kongsi memaparkan pratonton dan memuat turun imej", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: fakeReading(OFFICIAL_SHAH_ALAM) }),
    );
    await page.goto("/");
    // Pelayar ujian tiada Web Share: kongsi fail jatuh ke muat turun.
    await page.evaluate(() => {
      Object.defineProperty(navigator, "canShare", { value: undefined });
    });
    await page
      .getByRole("button", { name: "Kongsi status" })
      .filter({ visible: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Kongsi IPU terkini" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("img")).toHaveJSProperty("complete", true);
    // Kawasan dari senarai bandar: bendera negerinya pada kad.
    await expect(dialog.getByRole("img")).toHaveAttribute("src", /&g=selangor/);
    expect(
      await dialog
        .getByRole("img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBe(1080);

    const axe = await new AxeBuilder({ page })
      .include("[data-testid=share-sheet]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);

    const share = dialog.getByRole("button", { name: "Untuk Status (9:16)" });
    await expect(share).toBeEnabled();
    const download = page.waitForEvent("download");
    await share.click();
    expect((await download).suggestedFilename()).toBe(
      "hezy-shah-alam-story.png",
    );
    await expect(
      dialog.getByText("Imej dimuat turun dan pautan disalin."),
    ).toBeVisible();

    await dialog.getByRole("button", { name: "Salin pautan" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toMatch(
      /IPU Shah Alam: 172 \(Tidak Sihat\).*\/kongsi\?n=Shah\+Alam/,
    );

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("imej kad: dua format dan parameter tidak sah ditolak", async ({
    request,
  }) => {
    const base = "/kongsi/kad?n=Klang&i=146&s=apims&h=80,90,146&k=2&t=10:00";
    const square = await request.get(`${base}&f=square`);
    expect(square.status()).toBe(200);
    expect(square.headers()["content-type"]).toBe("image/png");
    const story = await request.get(`${base}&f=story`);
    expect(story.status()).toBe(200);
    expect((await story.body()).length).toBeGreaterThan(10_000);
    expect((await request.get("/kongsi/kad?n=Klang&i=abc")).status()).toBe(400);
  });

  test("imej kad dengan bendera negeri, kad negeri dan pratonton pautan", async ({
    request,
  }) => {
    const flagged = await request.get(
      "/kongsi/kad?n=Klang&i=146&s=apims&h=80,90,146&k=2&t=10:00&g=selangor",
    );
    expect(flagged.status()).toBe(200);
    const og = await request.get("/kongsi/og?n=Klang&i=146&s=apims&g=selangor");
    expect(og.headers()["content-type"]).toBe("image/png");
    for (const f of ["square", "story"]) {
      const res = await request.get(`/kongsi/negeri?g=selangor&l=ms&f=${f}`);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toBe("image/png");
    }
    expect((await request.get("/kongsi/negeri?g=atlantis")).status()).toBe(400);
  });
});

test.describe("muat semula", () => {
  /** Kira permintaan /api/aqi (menggantikan tiruan lalai). */
  async function countAqi(page: import("@playwright/test").Page) {
    const counter = { n: 0 };
    await page.route("**/api/aqi?**", (route) => {
      counter.n++;
      return route.fulfill({ json: fakeReading() });
    });
    return counter;
  }

  test("tarik ke bawah dan lepas memuat semula bacaan", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Gerak isyarat sentuh untuk telefon");
    await seedLocation(page);
    // Rekod getaran (Android) tanpa menggetarkan apa-apa.
    await page.addInitScript(() => {
      const w = window as unknown as { hezyVibrations: number };
      w.hezyVibrations = 0;
      navigator.vibrate = () => {
        w.hezyVibrations++;
        return true;
      };
    });
    const vibrations = () =>
      page.evaluate(
        () => (window as unknown as { hezyVibrations: number }).hezyVibrations,
      );
    const calls = await countAqi(page);
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /^IPU \d+/ }).filter({ visible: true }),
    ).toBeVisible();
    expect(calls.n).toBe(1);

    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x: 200, y }],
      });
    await touch("touchStart", 120);
    for (let y = 140; y <= 320; y += 20) await touch("touchMove", y);
    await expect(page.getByTestId("pull-indicator")).toHaveAttribute(
      "data-state",
      "pulling",
    );
    // Kad putih turun dengan rintangan (dihadkan) sementara langit kekal di tempatnya.
    const offset = () =>
      page
        .getByTestId("elastic-card")
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
    const pulled = await offset();
    expect(pulled).toBeGreaterThan(64);
    expect(pulled).toBeLessThanOrEqual(140);
    // Satu getaran ringan bila melepasi ambang, bukan setiap gerakan.
    expect(await vibrations()).toBe(1);
    await expect(page.getByTestId("sky")).toHaveCount(1);
    expect(
      await page
        .getByTestId("sky")
        .evaluate((el) => el.getBoundingClientRect().top),
    ).toBe(0);
    await touch("touchEnd");
    await expect.poll(() => calls.n).toBe(2);
    await expect(page.getByTestId("pull-indicator")).toHaveAttribute(
      "data-state",
      "idle",
    );
    await expect.poll(offset).toBeCloseTo(0, 0);

    // Tarikan pendek tidak memuat semula.
    await touch("touchStart", 120);
    await touch("touchMove", 160);
    await touch("touchEnd");
    await page.waitForTimeout(300);
    expect(calls.n).toBe(2);
    expect(await vibrations()).toBe(1);
  });

  test("desktop: butang Muat semula dan pintasan R", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Butang muat semula untuk desktop");
    await seedLocation(page);
    const calls = await countAqi(page);
    await page.goto("/");
    const button = page.getByRole("button", { name: "Muat semula" });
    await expect(button).toBeVisible();
    await expect.poll(() => calls.n).toBe(1);
    await button.click();
    await expect.poll(() => calls.n).toBe(2);
    await expect(button).toBeEnabled();
    await page.keyboard.press("r");
    await expect.poll(() => calls.n).toBe(3);
  });
});

test.describe("susun dan leret kegemaran", () => {
  const order = (page: import("@playwright/test").Page) =>
    page
      .getByTestId("favourite-list")
      .locator(":scope > li")
      .evaluateAll((els) =>
        els.map((el) =>
          el
            .querySelector("button[aria-label^='Susun semula']")
            ?.getAttribute("aria-label")
            ?.split(",")[0]
            .replace("Susun semula ", ""),
        ),
      );

  test("papan kekunci: anak panah memindah kegemaran dan diumumkan", async ({
    page,
  }) => {
    await seedLocation(page, [SHAH_ALAM, KLANG]);
    await page.goto("/lokasi#senarai");
    await expect.poll(() => order(page)).toEqual(["Shah Alam", "Klang"]);
    const handle = page.getByRole("button", {
      name: /^Susun semula Shah Alam/,
    });
    await handle.focus();
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => order(page)).toEqual(["Klang", "Shah Alam"]);
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Shah Alam dipindah ke kedudukan 2 daripada 2" }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: /^Susun semula Shah Alam/ }),
    ).toBeFocused();
    // Kekal selepas muat semula.
    await page.reload();
    await expect.poll(() => order(page)).toEqual(["Klang", "Shah Alam"]);
  });

  test("seret pemegang untuk susun semula (tetikus)", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Seret tetikus untuk desktop");
    await seedLocation(page, [SHAH_ALAM, KLANG]);
    await page.goto("/lokasi#senarai");
    const handles = page.getByTestId("reorder-handle");
    await expect(handles).toHaveCount(2);
    const from = (await handles.nth(0).boundingBox())!;
    const to = (await handles.nth(1).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
      steps: 8,
    });
    await page.mouse.up();
    await expect.poll(() => order(page)).toEqual(["Klang", "Shah Alam"]);
  });

  test("leret ke kiri untuk buang (sentuh)", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Gerak isyarat sentuh untuk telefon");
    await seedLocation(page, [SHAH_ALAM, KLANG]);
    await page.goto("/lokasi#senarai");
    const row = page.getByTestId("swipe-row").nth(1);
    await expect(row).toContainText("Klang");
    const box = (await row.boundingBox())!;
    const y = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x === undefined ? [] : [{ x, y }],
      });
    // Leretan pendek: kembali ke tempat asal.
    await touch("touchStart", box.x + box.width - 30);
    await touch("touchMove", box.x + box.width - 70);
    await touch("touchEnd");
    await expect(page.getByTestId("swipe-row")).toHaveCount(2);
    // Biar baris melantun semula dahulu (seperti jari pengguna diangkat).
    await page.waitForTimeout(300);
    // Leretan panjang: dibuang.
    await touch("touchStart", box.x + box.width - 20);
    for (let x = box.x + box.width - 40; x > box.x + 60; x -= 30)
      await touch("touchMove", x);
    await touch("touchEnd");
    await expect(page.getByTestId("swipe-row")).toHaveCount(1);
    await expect(page.getByTestId("swipe-row")).toContainText("Shah Alam");
  });
});

test.describe("mod gelap", () => {
  test.use({ colorScheme: "dark" });

  test("komponen baharu v0.6.0 tanpa pelanggaran axe dalam mod gelap", async ({
    page,
  }) => {
    const check = async () => {
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
    };
    // Skrin alu-aluan (pengguna baharu).
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Semak jerebu di kawasan anda" }),
    ).toBeVisible();
    await check();

    await seedLocation(page, [SHAH_ALAM, KLANG]);
    await page.evaluate(() => localStorage.clear());
    await page.goto("/");
    await expect(
      page.locator("h1[data-ipu-headline]").filter({ visible: true }),
    ).toBeVisible();
    await page
      .getByTestId("location-menu-button")
      .filter({ visible: true })
      .click();
    await expect(page.getByTestId("location-menu")).toBeVisible();
    await check();
    await page.keyboard.press("Escape");

    await page.goto("/lokasi");
    await page.locator('[title="Klang, IPU 146"]').click();
    await expect(page.getByTestId("map-sheet")).toBeVisible();
    await check();

    await page.goto("/lokasi#senarai");
    await page.reload();
    await expect(page.getByTestId("favourite-list")).toBeVisible();
    await check();
  });
});

test.describe("bendera negeri", () => {
  test("setiap negeri dan wilayah ada bendera; kredit di Privasi", async ({
    page,
    request,
  }) => {
    await page.goto("/negeri");
    const flags = page.locator("img[data-flag]");
    await expect(flags).toHaveCount(16);
    // Hiasan: nama negeri di sebelahnya, jadi alt kosong.
    await expect(flags.first()).toHaveAttribute("alt", "");
    for (const id of await flags.evaluateAll((els) =>
      els.map((e) => e.getAttribute("data-flag")),
    )) {
      const res = await request.get(`/flags/${id}.png`);
      expect(res.status(), id!).toBe(200);
    }
    await page.goto("/privasi");
    await expect(page.getByRole("heading", { name: "Kredit" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "CC BY-SA 3.0" }),
    ).toBeVisible();
  });
});

test.describe("navigasi", () => {
  test("ikon Phosphor terisi untuk halaman aktif sahaja", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/trend");
    const nav = page
      .getByRole("navigation", { name: "Navigasi utama" })
      .filter({ visible: true });
    const active = nav.getByRole("link", { name: "Trend" });
    await expect(active).toHaveAttribute("aria-current", "page");
    await expect(active.locator("svg")).toHaveAttribute("data-active", "true");
    await expect(nav.locator('svg[data-active="true"]')).toHaveCount(1);
    await nav.getByRole("link", { name: "Lokasi" }).click();
    await expect(
      nav.getByRole("link", { name: "Lokasi" }).locator("svg"),
    ).toHaveAttribute("data-active", "true");
    await expect(nav.locator('svg[data-active="true"]')).toHaveCount(1);
    await page.screenshot({ path: "test-results/navigasi.png" });
  });
});

test.describe("skrin pembuka iOS", () => {
  test("pautan apple-touch-startup-image untuk setiap saiz dan tema", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    const links = page.locator('link[rel="apple-touch-startup-image"]');
    await expect(links).toHaveCount(32);
    const dark = page.locator(
      'link[rel="apple-touch-startup-image"][href="/splash/splash-1179x2556-dark.png"]',
    );
    await expect(dark).toHaveAttribute("media", /prefers-color-scheme: dark/);
    const res = await request.get("/splash/splash-1179x2556-dark.png");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  });
});

test.describe("peralihan skrin", () => {
  test("tab bertukar terus, masuk lebih dalam menggelongsor; bar navigasi kekal", async ({
    page,
  }) => {
    await seedLocation(page);
    // Rekod jenis peralihan yang diminta React kepada pelayar.
    await page.addInitScript(() => {
      const w = window as unknown as { hezyVt: string[][] };
      w.hezyVt = [];
      const original = document.startViewTransition?.bind(document);
      if (!original) return;
      document.startViewTransition = ((arg: unknown) => {
        const types =
          arg && typeof arg === "object" && "types" in arg
            ? [...((arg as { types: Iterable<string> }).types ?? [])]
            : [];
        w.hezyVt.push(types);
        return original(arg as never);
      }) as typeof document.startViewTransition;
    });
    const types = () =>
      page.evaluate(() => (window as unknown as { hezyVt: string[][] }).hezyVt);
    await page.goto("/tetapan");
    const nav = page
      .getByRole("navigation", { name: "Navigasi utama" })
      .filter({ visible: true });
    await nav.getByRole("link", { name: "Lokasi" }).click();
    await expect(page).toHaveURL(/\/lokasi$/);
    // Tukar tab: tiada animasi (tiada jenis peralihan).
    expect((await types()).flat()).not.toContain("nav-tab");
    await page.getByRole("link", { name: /IPU mengikut negeri/ }).click();
    await expect(page).toHaveURL(/\/negeri$/);
    await expect.poll(types).toContainEqual(["nav-forward"]);
    await page
      .getByRole("navigation", { name: "Laluan" })
      .getByRole("link", { name: "Lokasi" })
      .click();
    await expect(page).toHaveURL(/\/lokasi$/);
    await expect.poll(types).toContainEqual(["nav-back"]);
    expect(
      await page
        .locator("[data-bottom-nav]")
        .evaluate((el) => getComputedStyle(el).viewTransitionName),
    ).toBe("bottom-nav");
  });
});

test.describe("rangka muat", () => {
  test("Utama memaparkan rangka bentuk baharu semasa bacaan dimuat", async ({
    page,
    isMobile,
  }) => {
    await seedLocation(page);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await page.route("**/api/aqi?**", async (route) => {
      await gate;
      await route.fulfill({ json: fakeReading() });
    });
    await page.goto("/");
    const skeleton = page
      .getByTestId("headline-skeleton")
      .filter({ visible: true });
    await expect(skeleton).toBeVisible();
    if (isMobile) {
      await expect(page.getByTestId("trend-link-skeleton")).toBeVisible();
      await page.screenshot({ path: "test-results/rangka-telefon.png" });
    }
    release();
    await expect(skeleton).toBeHidden();
    await expect(
      page.locator("h1[data-ipu-headline]").filter({ visible: true }),
    ).toHaveText("156");
    await expect(page.getByTestId("trend-link-skeleton")).toHaveCount(0);
  });
});

test.describe("nombor IPU beranimasi", () => {
  test("dikira dari nilai lama ke nilai baharu bila bacaan berubah", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Muat semula melalui pintasan R (desktop)");
    await seedLocation(page);
    let n = 0;
    await page.route("**/api/aqi?**", (route) => {
      n++;
      const reading = fakeReading();
      if (n > 1)
        reading.current = {
          ...reading.current,
          ipu: 60,
          category: "sederhana",
          label: "Sederhana",
        };
      return route.fulfill({ json: reading });
    });
    await page.goto("/");
    const headline = page
      .locator("h1[data-ipu-headline]")
      .filter({ visible: true });
    // Paparan pertama: terus nilai sebenar, tiada kiraan dari 0.
    await expect(headline).toHaveText("156");
    await expect(
      page.getByRole("button", { name: "Muat semula" }),
    ).toBeEnabled();
    const seen = new Set<string>();
    await page.exposeFunction("hezySeen", (v: string) => seen.add(v));
    await headline.evaluate((el) => {
      new MutationObserver(() =>
        (window as unknown as { hezySeen: (v: string) => void }).hezySeen(
          el.textContent ?? "",
        ),
      ).observe(el, { subtree: true, characterData: true, childList: true });
    });
    await page.keyboard.press("r");
    await expect(headline).toHaveText("60");
    await expect(headline).toHaveAttribute("aria-label", /IPU 60/);
    // Nilai pertengahan dipaparkan semasa kiraan.
    expect([...seen].some((v) => +v > 60 && +v < 156)).toBe(true);
  });

  test("prefers-reduced-motion: terus ke nilai baharu", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Muat semula melalui pintasan R (desktop)");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedLocation(page);
    let n = 0;
    await page.route("**/api/aqi?**", (route) => {
      n++;
      const reading = fakeReading();
      if (n > 1)
        reading.current = {
          ...reading.current,
          ipu: 60,
          category: "sederhana",
          label: "Sederhana",
        };
      return route.fulfill({ json: reading });
    });
    await page.goto("/");
    const headline = page
      .locator("h1[data-ipu-headline]")
      .filter({ visible: true });
    await expect(headline).toHaveText("156");
    await expect(
      page.getByRole("button", { name: "Muat semula" }),
    ).toBeEnabled();
    const seen = new Set<string>();
    await page.exposeFunction("hezySeen", (v: string) => seen.add(v));
    await headline.evaluate((el) => {
      new MutationObserver(() =>
        (window as unknown as { hezySeen: (v: string) => void }).hezySeen(
          el.textContent ?? "",
        ),
      ).observe(el, { subtree: true, characterData: true, childList: true });
    });
    await page.keyboard.press("r");
    await expect(headline).toHaveText("60");
    expect([...seen].filter((v) => v !== "60")).toEqual([]);
  });
});

test.describe("bacaan rasmi APIMS", () => {
  test("IPU rasmi stesen terdekat diutamakan berbanding anggaran", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: fakeReading(OFFICIAL_SHAH_ALAM) }),
    );
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "IPU 172, Tidak Sihat" }),
    ).toBeVisible();
    await expect(
      page
        .getByText("Stesen Shah Alam · 5.6 km", { exact: false })
        .filter({ visible: true }),
    ).toBeVisible();
    // Butiran di sebalik ⓘ: sumber penuh, pencemar dan anggaran model.
    const info = page
      .getByRole("button", { name: "Butiran sumber bacaan" })
      .filter({ visible: true });
    await info.click();
    const details = page.getByRole("dialog", { name: "Sumber bacaan" });
    await expect(details).toContainText(
      "IPU rasmi APIMS (Jabatan Alam Sekitar)",
    );
    await expect(details).toContainText("PM2.5");
    await expect(details).toContainText("Anggaran model156");
  });
});

test.describe("peta stesen", () => {
  test("memaparkan stesen APIMS dan memilih stesen sebagai lokasi semasa", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    await expect(
      page.getByRole("region", { name: "Peta stesen APIMS" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "STESEN TERDEKAT" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /Klang.*146/ }).click();
    await expect(page.getByRole("heading", { name: "Klang" })).toBeVisible();
    await page.getByRole("button", { name: "Jadikan lokasi semasa" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(
      page
        .getByRole("button", { name: /Klang — tukar lokasi/ })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  });

  test("pin dihimpunkan bila dizum keluar; klik himpunan menzum masuk", async ({
    page,
  }) => {
    // Tanpa lokasi semasa: peta bermula dizum keluar (zum minimum ikut rantau Asia Tenggara,
    // bergantung pada lebar skrin) — Klang dan stesen berdekatan dihimpunkan.
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    const cluster = page.locator('[title$="stesen, IPU tertinggi 146"]');
    await expect(cluster).toBeVisible();
    await expect(page.locator('[title="Klang, IPU 146"]')).toHaveCount(0);
    await cluster.click();
    // Dizum masuk ke kawasan himpunan: setiap stesen kini pin sendiri.
    await expect(page.locator('[title="Klang, IPU 146"]')).toBeVisible();
    await expect(page.locator('[title="Shah Alam, IPU 72"]')).toBeVisible();
    await expect(
      page.locator('[title$="stesen, IPU tertinggi 146"]'),
    ).toHaveCount(0);
  });

  test("peta tidak boleh dizum keluar melepasi rantau Asia Tenggara", async ({
    page,
  }) => {
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    const zoomOut = page.getByRole("button", { name: "Zum keluar" });
    await expect(
      page.getByRole("region", { name: "Peta stesen APIMS" }),
    ).toBeVisible();
    for (let i = 0; i < 6; i++) await zoomOut.click({ force: true });
    await expect(zoomOut).toBeDisabled();
  });

  test("kad stesen sebagai helaian di atas peta; Tutup dan Escape", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    const pin = page.locator('[title="Klang, IPU 146"]');
    await pin.click();
    const sheet = page.getByTestId("map-sheet");
    await expect(sheet.getByRole("heading", { name: "Klang" })).toBeVisible();
    // Helaian berada di dalam kawasan peta (bukan di bawahnya).
    const mapBox = (await page
      .getByRole("region", { name: "Peta stesen APIMS" })
      .boundingBox())!;
    // Tunggu animasi naik selesai sebelum mengukur.
    await expect
      .poll(async () => {
        const box = (await sheet.boundingBox())!;
        return box.y + box.height;
      })
      .toBeLessThanOrEqual(mapBox.y + mapBox.height + 1);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await pin.click();
    await page.getByRole("button", { name: "Tutup" }).click();
    await expect(sheet).toHaveCount(0);
  });

  test("taburan IPU: cip menghidupkan lapisan dan legenda", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    const heat = await layerSwitch(page, "Taburan IPU");
    await expect(heat).not.toBeChecked();
    await expect(page.locator("canvas.hezy-heat")).toHaveCount(0);
    const region = page.waitForRequest((r) =>
      r.url().includes("/api/waqi?scope=region"),
    );
    await heat.check();
    await expect(page.locator("canvas.hezy-heat")).toHaveCount(1);
    // Luar Malaysia: sensor WAQI seluruh rantau diambil bila lapisan dihidupkan.
    await region;
    await expect(page.getByTestId("heat-legend")).toBeVisible();
    // Lapisan berwarna di sekitar stesen (bukan kosong).
    await expect
      .poll(() =>
        page.locator("canvas.hezy-heat").evaluate((c: HTMLCanvasElement) => {
          const d = c
            .getContext("2d")!
            .getImageData(0, 0, c.width, c.height).data;
          let n = 0;
          for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
          return n;
        }),
      )
      .toBeGreaterThan(100);
    await heat.uncheck();
    await expect(page.locator("canvas.hezy-heat")).toHaveCount(0);
  });

  test("aliran angin: zarah beranimasi; statik bila gerakan dikurangkan", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    const wind = page.locator("canvas.hezy-wind");
    await expect(wind).toHaveAttribute("data-mode", "animated");
    await (await layerSwitch(page, "Angin")).uncheck();
    await expect(wind).toHaveCount(0);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await page.getByRole("tab", { name: "Peta" }).click();
    await expect(page.locator("canvas.hezy-wind")).toHaveAttribute(
      "data-mode",
      "static",
    );
  });

  test("lapisan sensor tambahan WAQI tanpa pendua APIMS", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    const toggle = await layerSwitch(page, "Sensor (1)");
    await expect(toggle).toBeChecked();
    await page.keyboard.press("Escape");
    const pin = page.locator('[title="Jalan Anggun 3P, AQI 88"]');
    await expect(pin).toBeVisible();
    await expect(page.locator('[title^="Klang, Selangor"]')).toHaveCount(0);

    // Sensor ini ~5 km dari stesen Shah Alam (pin rasmi di atas): zum masuk dahulu.
    await page.getByRole("button", { name: "Zum masuk" }).click();
    await page.getByRole("button", { name: "Zum masuk" }).click();
    await pin.click();
    await expect(
      page.getByRole("heading", { name: "Jalan Anggun 3P" }),
    ).toBeVisible();
    await expect(
      page.getByText("Sensor tambahan WAQI · skala AQI AS"),
    ).toBeVisible();

    await (await layerSwitch(page, "Sensor (1)")).uncheck();
    await expect(pin).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Jalan Anggun 3P" }),
    ).toHaveCount(0);
  });

  test("tiada pelanggaran kebolehcapaian pada tab Peta", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    await page.getByRole("tab", { name: "Peta" }).click();
    await expect(
      page.getByRole("heading", { name: "STESEN TERDEKAT" }),
    ).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
  });
});

test.describe("trend rasmi APIMS", () => {
  test("jam lepas menggunakan bacaan rasmi, jam akan datang ramalan", async ({
    page,
  }) => {
    await seedLocation(page);
    const reading = fakeReading(OFFICIAL_SHAH_ALAM);
    reading.today = reading.today.map((h) =>
      h.forecast ? h : { ...h, officialIpu: 172 },
    );
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: reading }),
    );
    await page.goto("/trend");
    const legend = page.getByTestId("hour-legend");
    await expect(legend).toContainText("Lepas (rasmi)");
    await expect(legend).toContainText("Ramalan");
    await expect(legend).toContainText("Kini");
    await expect(
      page.getByRole("slider", { name: "Graf IPU hari ini, jam demi jam" }),
    ).toHaveAccessibleDescription(/Tertinggi 172/);
  });

  test("ramalan yang dibetulkan dilabel dengan jelas", async ({ page }) => {
    const reading = fakeReading(OFFICIAL_SHAH_ALAM) as ReturnType<
      typeof fakeReading
    > & { correction: unknown };
    reading.correction = {
      offsetPm25: 80.3,
      matchedHours: 6,
      anchorTime: "2026-10-11T10:00",
      anchorIpu: 172,
    };
    reading.today = reading.today.map((h) =>
      h.forecast ? { ...h, corrected: true } : h,
    );
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: reading }),
    );
    await page.goto("/trend");
    await expect(
      page
        .getByTestId("hour-legend")
        .getByTitle("Ramalan dibetulkan dengan bacaan APIMS"),
    ).toBeVisible();
    // Penerangan kaedah kini dalam helaian ⓘ "Hari ini".
    await page.getByRole("button", { name: "Tentang graf hari ini" }).click();
    await expect(page.getByTestId("info-today")).toContainText(
      /Ramalan dikira seperti JAS \(purata 24 jam\), bermula pada bacaan rasmi terkini/,
    );
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("info-today")).toHaveCount(0);
    const chart = page.getByRole("slider", {
      name: "Graf IPU hari ini, jam demi jam",
    });
    await chart.focus();
    await page.keyboard.press("End");
    await expect(chart).toHaveAttribute(
      "aria-valuetext",
      /· Ramalan dibetulkan$/,
    );
  });

  test("heatmap sejarah 12 minggu dengan legenda APIMS", async ({ page }) => {
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: fakeReading(OFFICIAL_SHAH_ALAM) }),
    );
    await page.goto("/trend");
    await expect(
      page.getByRole("heading", { name: "Sejarah 12 minggu" }),
    ).toBeVisible();
    const grid = page.getByRole("group", {
      name: "Heatmap IPU harian, 12 minggu",
    });
    await expect(grid.getByRole("button")).toHaveCount(84);
    // Telefon: grid memenuhi lebar hingga tepi kanan kad butiran (v0.7.6).
    // Desktop menambah minggu, tetapi fixture hanya 84 hari, jadi kotak dihadkan.
    if (test.info().project.name === "telefon") {
      const gridBox = await grid.boundingBox();
      const cardBox = await page.getByTestId("history-day").boundingBox();
      expect(
        Math.abs(gridBox!.x + gridBox!.width - (cardBox!.x + cardBox!.width)),
      ).toBeLessThan(8);
    }
    // Lalai: hari ini.
    const today = grid.getByRole("button", { name: /^Isn 12 Okt/ });
    await expect(today).toHaveAttribute("aria-pressed", "true");
    // Kad butiran: hari penuh, tarikh penuh di bawah, maks dan purata di kanan.
    const detail = page.getByTestId("history-day");
    await expect(detail).toContainText("Isnin");
    await expect(detail).toContainText("12 Oktober 2026 (setakat ini)");
    await expect(detail).toContainText("Purata 133");
    await expect(detail).not.toContainText("jam data");

    await grid
      .getByRole("button", { name: "Jum 9 Okt: maks 99, Sederhana" })
      .click();
    await expect(detail).toContainText("Jumaat");
    await expect(detail).toContainText("Purata 79");

    // Papan kekunci: anak panah ke atas = hari sebelumnya.
    await page.keyboard.press("ArrowUp");
    await expect(
      grid.getByRole("button", { name: /^Kha 8 Okt/ }),
    ).toBeFocused();

    await expect(
      page.getByRole("img", { name: "Petunjuk warna: Baik hingga Berbahaya" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Tentang sejarah 12 minggu" })
      .click();
    await expect(page.getByTestId("info-history")).toContainText(
      "Data dikumpul sejak Sel 6 Okt (7 hari).",
    );
    await page.keyboard.press("Escape");
    const results = await new AxeBuilder({ page })
      .include("#sejarah-ipu")
      .include('[aria-labelledby="sejarah-ipu"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test("ketepatan ±N dipaparkan di Utama, graf dan Tetapan", async ({
    page,
  }) => {
    const reading = {
      ...fakeReading(),
      accuracy: {
        estimate: 24,
        forecast: 19,
        forecastRaw: 50,
        forecastJas: 15,
        days: 4,
        jasDays: 4,
        scope: "station",
      },
    };
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: reading }),
    );
    await page.goto("/");
    await page
      .getByRole("button", { name: "Butiran sumber bacaan" })
      .filter({ visible: true })
      .click();
    await expect(
      page
        .getByText(/biasanya ±24 berbanding bacaan rasmi/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await page.goto("/trend");
    await expect(
      // Ralat model E (yang dipaparkan sejak v0.8.7), bukan kaedah lama (±19).
      page.getByTestId("hour-legend").getByText(/Ramalan \(biasanya ±15\)/),
    ).toBeVisible();
    await page.goto("/tetapan");
    await expect(page.getByText("±22 IPU", { exact: true })).toBeVisible();
    await expect(
      page.getByText("±12 IPU (model asal ±47)", { exact: true }),
    ).toBeVisible();
  });

  test("kembali ke anggaran model bila tiada sejarah rasmi", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/trend");
    await expect(
      page.getByTestId("hour-legend").getByText("Lepas (anggaran)"),
    ).toBeVisible();
  });
});

test.describe("status sekolah", () => {
  test.beforeEach(async ({ page }) => {
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: fakeReading(OFFICIAL_SHAH_ALAM) }),
    );
  });

  test("dipaparkan untuk profil Kanak-kanak: tajuk ringkas, semak keputusan rasmi", async ({
    page,
  }) => {
    await page.goto("/tetapan");
    await chooseProfile(page, "Kanak-kanak");
    await page.goto("/");
    const card = page.getByTestId("school-card").filter({ visible: true });
    await expect(card).toContainText("Aktiviti luar dihentikan");
    await expect(card).toContainText("Semak keputusan rasmi sekolah");
    // Tiada ambang, ramalan penutupan atau arahan "sekolah dibuka".
    await expect(card).not.toContainText(/dibuka|\d{3}/);
    await expect(card).toHaveAttribute("data-level", "no-outdoor");
    await card.click();
    const sheet = page.getByRole("dialog", {
      name: "Aktiviti luar dihentikan",
    });
    await expect(sheet).toContainText(
      "Tiada perhimpunan, sukan atau kokurikulum di luar",
    );
    await expect(sheet).toContainText(
      "Keputusan rasmi oleh sekolah, PPD dan JPN",
    );
    await expect(sheet).toContainText("Berdasarkan IPU rasmi 172");
    await expect(sheet).not.toContainText("dibuka");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await page.goto("/trend");
    await expect(page.getByTestId("school-card")).toBeVisible();
  });

  test("bacaan jam 2 petang kekal tinggi: isyarat pantau pengumuman", async ({
    page,
  }) => {
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({
        json: {
          ...fakeReading(OFFICIAL_SHAH_ALAM),
          schoolTwoPm: [140, 158, 172],
        },
      }),
    );
    await page.goto("/tetapan");
    await chooseProfile(page, "Kanak-kanak");
    await page.goto("/");
    const card = page.getByTestId("school-card").filter({ visible: true });
    await expect(card).toHaveAttribute("data-persistent", "true");
    await expect(card).toContainText(
      "Bacaan tinggi berterusan · Pantau pengumuman sekolah",
    );
    await expect(card).not.toContainText("ditutup esok");
  });

  test("tersembunyi untuk profil Umum kecuali dipilih di Tetapan", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "IPU 172, Tidak Sihat" }),
    ).toBeVisible();
    await expect(page.getByTestId("school-card")).toHaveCount(0);

    await page.goto("/tetapan");
    await page.getByLabel(/Papar status sekolah/).check();
    await page.goto("/");
    await expect(
      page.getByTestId("school-card").filter({ visible: true }),
    ).toBeVisible();
  });
});

test.describe("Bahasa Inggeris", () => {
  test("bahasa boleh ditukar ke English dan kekal selepas muat semula", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: fakeReading(OFFICIAL_SHAH_ALAM) }),
    );
    await page.goto("/tetapan");
    await page.getByRole("radio", { name: "English" }).check();
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByRole("heading", { name: "API 172, Unhealthy" }),
    ).toBeVisible();
    await expect(
      page
        // Nasihat ikut keadaan (waktu/arah IPU), mana-mana ayat Tidak Sihat dalam English.
        .getByText(
          /Put off outdoor|strenuous outdoor|Cut back on outdoor|indoor activities|before bed|windows closed|getting worse|improving, but limit|Rain helps/,
        )
        .filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "Main navigation" })
        .filter({ visible: true })
        .getByRole("link", { name: "Trend" }),
    ).toBeVisible();

    await page.goto("/trend");
    await expect(
      page.getByRole("heading", { name: "Today", exact: true }),
    ).toBeVisible();

    await page.goto("/tetapan");
    await page.getByRole("radio", { name: "Bahasa Melayu" }).check();
    await expect(page.getByRole("heading", { name: "Tetapan" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ms");
  });
});

test.describe("pasang di iPhone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });

  test("Utama memaparkan banner pasang yang boleh ditutup", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/");
    const banner = page
      .getByRole("region", { name: "Pasang Hezy di skrin utama" })
      .filter({ visible: true });
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: "Cara pasang" }).click();
    await expect(banner.getByText("Tatal ke bawah dan pilih")).toBeVisible();
    await banner.getByRole("button", { name: "Tutup banner pasang" }).click();
    await expect(banner).toHaveCount(0);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: /^IPU \d+/ }).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Pasang Hezy di skrin utama" }),
    ).toHaveCount(0);
  });

  test("Tetapan memaparkan panduan langkah demi langkah", async ({ page }) => {
    await page.goto("/tetapan");
    const button = page.getByRole("button", { name: "Cara pasang" });
    await expect(button).toBeVisible();
    await button.click();
    await expect(page.getByText("Tatal ke bawah dan pilih")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Tutup panduan" }),
    ).toHaveAttribute("aria-expanded", "true");
  });
});

test.describe("privasi", () => {
  test("halaman Privasi dari Tetapan, tanpa pelanggaran axe", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.goto("/tetapan");
    await page.getByRole("link", { name: "Privasi dan data anda" }).click();
    await expect(page).toHaveURL(/\/privasi$/);
    await expect(
      page.getByRole("heading", { name: "Privasi dan data anda" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Log ralat" }),
    ).toBeVisible();
    // Tajuk dokumen dikemas kini selepas peralihan skrin selesai.
    await expect(page).toHaveTitle(/Privasi/);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

test.describe("halaman negeri dan kongsi dalam English", () => {
  test("ikut bahasa pengguna selepas hidrasi", async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "hezy:prefs:v1",
        JSON.stringify({ lang: "en", theme: "system", profile: "umum" }),
      ),
    );
    await page.goto("/negeri");
    await expect(
      page.getByRole("heading", { name: "API by state", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText("FEDERAL TERRITORIES")).toBeVisible();
    await page.goto("/negeri/selangor");
    await expect(
      page.getByRole("heading", { name: "Selangor API today" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "All states" })).toBeVisible();
    await page.goto("/kongsi?n=Klang&i=146&s=apims");
    await expect(
      page.getByRole("heading", { name: "Shared haze status" }),
    ).toBeVisible();
    await expect(page.getByText("Unhealthy", { exact: true })).toBeVisible();
  });
});

test.describe("halaman negeri", () => {
  test("indeks menyenaraikan 16 negeri dan wilayah", async ({ page }) => {
    await page.goto("/negeri");
    await expect(
      page.getByRole("heading", { name: "IPU mengikut negeri" }),
    ).toBeVisible();
    await expect(page.locator('a[href^="/negeri/"]')).toHaveCount(16);
    // Susunan ikut peta: Perlis di atas, Johor, kemudian Sarawak dan Sabah; wilayah berasingan.
    const negeri = page.getByRole("region", { name: "NEGERI" });
    const names = await negeri
      .locator('a[href^="/negeri/"] [data-name]')
      .allTextContents();
    expect(names).toEqual([
      "Perlis",
      "Kedah",
      "Kelantan",
      "Pulau Pinang",
      "Terengganu",
      "Perak",
      "Pahang",
      "Selangor",
      "Negeri Sembilan",
      "Melaka",
      "Johor",
      "Sarawak",
      "Sabah",
    ]);
    await expect(
      page
        .getByRole("region", { name: "WILAYAH PERSEKUTUAN" })
        .locator('a[href^="/negeri/"]'),
    ).toHaveCount(3);
  });

  test("Lokasi mempunyai butang ke IPU mengikut negeri", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    await page.getByRole("link", { name: /IPU mengikut negeri/ }).click();
    await expect(page).toHaveURL(/\/negeri$/);
    await page.getByRole("link", { name: /^Selangor/ }).click();
    await expect(page).toHaveURL(/\/negeri\/selangor$/);
  });

  test("halaman Selangor memaparkan jadual stesen atau notis", async ({
    page,
  }) => {
    await page.goto("/negeri/selangor");
    await expect(page).toHaveTitle("IPU Selangor hari ini · Hezy");
    await expect(
      page.getByRole("heading", { name: "IPU Selangor hari ini" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("table", { name: "IPU rasmi stesen APIMS di Selangor" })
        .or(page.getByText("Data APIMS tidak dapat diambil", { exact: false })),
    ).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test("butang Gambar membuka kad imej negeri", async ({ page }) => {
    await page.goto("/negeri/selangor");
    const button = page.getByRole("button", { name: "Gambar" });
    // Tiada butang bila APIMS gagal (tiada bacaan).
    if (!(await button.isVisible())) return;
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Kongsi gambar Selangor" });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("img")).toHaveAttribute(
      "src",
      "/kongsi/negeri?g=selangor&l=ms&f=square",
    );
    await expect(
      dialog.getByRole("button", { name: "Kongsi gambar" }),
    ).toBeEnabled();
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      /\/kongsi\/negeri\?g=selangor/,
    );
  });

  test("sitemap merangkumi halaman negeri", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    expect(xml).toContain("https://hezy.my/negeri/selangor");
    expect(xml).toContain("https://hezy.my/negeri/labuan");
  });
});

test.describe("bandingkan lokasi", () => {
  test("desktop membandingkan lokasi semasa dan kegemaran", async ({
    page,
    isMobile,
  }) => {
    await seedLocation(page, [KLANG]);
    await page.goto("/trend");
    if (isMobile) {
      await expect(
        page.getByRole("heading", { name: "Ramalan harian" }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Bandingkan lokasi" }),
      ).toHaveCount(0);
      return;
    }
    await expect(
      page.getByRole("heading", { name: "Bandingkan lokasi" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Shah Alam", pressed: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Klang", pressed: true }),
    ).toBeVisible();
    const compare = page.getByRole("slider", {
      name: "Graf perbandingan IPU hari ini",
    });
    await expect(compare).toBeVisible();
    await expect(compare).toHaveAttribute("aria-valuetext", "10 AM");
    await compare.focus();
    await page.keyboard.press("ArrowRight");
    await expect(compare).toHaveAttribute("aria-valuetext", "11 AM");
    await page.getByRole("button", { name: "Klang", pressed: true }).click();
    await expect(
      page.getByRole("button", { name: "Klang", pressed: false }),
    ).toBeVisible();
  });
});

test.describe("API", () => {
  test("kongsi: halaman mempunyai kad Open Graph dan imej PNG", async ({
    page,
    request,
  }) => {
    await page.goto("/kongsi?n=Shah%20Alam&i=172&s=apims");
    await expect(
      page.getByRole("heading", { name: "Status jerebu yang dikongsi" }),
    ).toBeVisible();
    await expect(
      page.getByText("IPU rasmi APIMS (JAS)", { exact: false }),
    ).toBeVisible();
    const ogImage = await page
      .locator('meta[property="og:image"]')
      .getAttribute("content");
    expect(ogImage).toContain("/kongsi/og?n=Shah+Alam&i=172&s=apims");
    await expect(page).toHaveTitle("IPU Shah Alam: 172 (Tidak Sihat) · Hezy");

    const image = await request.get("/kongsi/og?n=Shah%20Alam&i=172&s=apims");
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/png");
  });

  test("kongsi: pautan tidak sah tidak memaparkan kandungan sewenang-wenangnya", async ({
    page,
  }) => {
    await page.goto("/kongsi?n=%3Cscript%3E&i=9999");
    await expect(page.getByText("Pautan kongsi ini tidak sah.")).toBeVisible();
  });

  test("push: menolak langganan tidak sah", async ({ request }) => {
    const res = await request.post("/api/push/subscribe", {
      data: {
        subscription: { endpoint: "http://bukan-https" },
        lat: 3.07,
        lon: 101.52,
      },
    });
    expect(res.status()).toBe(PUSH_PAUSED ? 503 : 400);
    const bad = await request.post("/api/push/unsubscribe", {
      data: { endpoint: 42 },
    });
    expect(bad.status()).toBe(400);
  });

  test("push: menolak endpoint bukan perkhidmatan push (SSRF)", async ({
    request,
  }) => {
    const res = await request.post("/api/push/subscribe", {
      data: {
        subscription: {
          endpoint: "https://jahat.example/hook",
          keys: { p256dh: "BAbc", auth: "xyz" },
        },
        lat: 3.07,
        lon: 101.52,
      },
    });
    expect(res.status()).toBe(PUSH_PAUSED ? 503 : 400);
    const cross = await request.post("/api/log", {
      headers: { origin: "https://jahat.example" },
      data: {},
    });
    expect(cross.status()).toBe(403);
  });

  test("keselamatan: pengepala CSP dan anti-bingkai", async ({ request }) => {
    const headers = (await request.get("/")).headers();
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  test("MetMalaysia: kad amaran di Utama dan ramalan rasmi di Trend", async ({
    page,
  }) => {
    await seedLocation(page);
    const met = {
      state: "selangor",
      warnings: [
        {
          title: { ms: "Amaran Ribut Petir", en: "Thunderstorms Warning" },
          issued: "2026-10-11T09:30",
          validFrom: "2026-10-11T09:30",
          validTo: "2026-10-11T13:00",
          area: {
            ms: "Selangor (Klang, Petaling dan Gombak)",
            en: "Selangor (Klang, Petaling and Gombak)",
          },
        },
      ],
      forecast: [
        {
          date: "2026-10-11",
          morning: "Jerebu",
          afternoon: "Ribut petir di beberapa tempat",
          night: "Tiada Hujan",
          summary: "Ribut petir di beberapa tempat",
          when: "Petang",
          min: 24,
          max: 33,
        },
      ],
    };
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({ json: { ...fakeReading(), met } }),
    );
    await page.goto("/");
    // Utama merender susun atur telefon dan desktop; pilih yang kelihatan.
    const card = page.getByTestId("met-warning").filter({ visible: true });
    await expect(card).toContainText("Amaran Ribut Petir");
    await expect(card).toContainText("Selangor (Klang, Petaling dan Gombak)");
    await expect(card).toContainText("Sehingga 1:00 PM");
    await page.goto("/trend");
    const forecast = page.getByTestId("met-forecast");
    await expect(forecast).toContainText("Ramalan rasmi MetMalaysia");
    // Kad ringkas (v0.8.9): label pendek + kelayakan, pagi/petang/malam berikon.
    await expect(forecast).toContainText("Hari ini");
    await expect(forecast).toContainText("Ribut petir");
    await expect(forecast).toContainText("beberapa tempat");
    await expect(forecast).toContainText("Jerebu");
    // Suhu rasmi MetMalaysia kini dalam Ramalan harian, bukan dalam kad.
    await expect(forecast).not.toContainText("33°");
    await expect(
      page.getByTestId("daily-forecast").locator("li").first(),
    ).toContainText("33°/24°");
    // Negeri dan sumber dalam helaian ⓘ.
    await page
      .getByRole("button", { name: "Tentang ramalan rasmi MetMalaysia" })
      .click();
    await expect(page.getByTestId("info-met")).toContainText("data.gov.my");
  });

  test("proksi WAQI: hanya skop tetap dan asal yang sama", async ({
    request,
  }) => {
    const bad = await request.get("/api/waqi?scope=https://jahat.example");
    // 503 bila token tiada (binaan tanpa WAQI), 400 bila skop tidak sah.
    expect([400, 503]).toContain(bad.status());
    expect(bad.headers()["cache-control"]).toBe("no-store");
    const cross = await request.get("/api/waqi?scope=malaysia", {
      headers: { origin: "https://jahat.example" },
    });
    expect([403, 503]).toContain(cross.status());
  });

  test("push: semakan berkala memerlukan rahsia", async ({ request }) => {
    const res = await request.get("/api/push/check");
    // 401 bila CRON_SECRET dikonfigurasi, 503 bila belum (cth. dalam CI).
    expect([401, 503]).toContain(res.status());
  });

  test("menolak koordinat di luar Malaysia", async ({ request }) => {
    const res = await request.get("/api/aqi?lat=13.75&lon=100.5");
    expect(res.status()).toBe(400);
    expect(await res.json()).toEqual({
      error: "Lokasi berada di luar Malaysia.",
    });
  });

  test("manifest PWA sah", async ({ request }) => {
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({
      short_name: "Hezy",
      display: "standalone",
      start_url: "/",
    });
    expect(
      manifest.icons.some((i: { purpose: string }) => i.purpose === "maskable"),
    ).toBe(true);
    expect(manifest.shortcuts.map((x: { url: string }) => x.url)).toEqual([
      "/trend",
      "/lokasi",
      "/tetapan",
    ]);
    for (const shortcut of manifest.shortcuts) {
      const icon = await request.get(shortcut.icons[0].src);
      expect(icon.headers()["content-type"]).toBe("image/png");
    }
  });
});

test.describe("luar talian", () => {
  test.use({ serviceWorkers: "allow" });

  test("aplikasi dibuka semula tanpa internet dengan bacaan tersimpan", async ({
    page,
    context,
  }) => {
    await seedLocation(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /^IPU \d+/ })).toBeVisible();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) =>
          navigator.serviceWorker.addEventListener("controllerchange", resolve),
        );
      }
    });

    await context.setOffline(true);
    await expect(
      page.getByText("Luar talian · Memaparkan bacaan terakhir yang disimpan"),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: /^IPU \d+/ })).toBeVisible();
    await context.setOffline(false);
  });
});

test.describe("kebolehcapaian (axe, WCAG 2.1 AA)", () => {
  for (const path of ["/", "/trend", "/lokasi", "/tetapan"]) {
    test(`tiada pelanggaran pada ${path}`, async ({ page }) => {
      await seedLocation(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const summary = results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      );
      expect(summary).toEqual([]);
    });
  }
});

test.describe("kebolehcapaian mod gelap", () => {
  test.use({ colorScheme: "dark" });

  for (const path of ["/", "/trend", "/lokasi", "/tetapan"]) {
    test(`tiada pelanggaran pada ${path}`, async ({ page }) => {
      await seedLocation(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const summary = results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      );
      expect(summary).toEqual([]);
    });
  }
});

test.describe("Lokasi v0.7.7", () => {
  test("butang Lapisan membuka helaian suis dengan ⓘ", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    const button = page.getByRole("button", {
      name: /^Lapisan peta, \d+ aktif$/,
    });
    await expect(button).toBeVisible();
    // Teks penerangan panjang tidak lagi di bawah peta.
    await expect(page.getByText(/Garisan bergerak menunjukkan/)).toHaveCount(0);
    await button.click();
    const sheet = page.getByTestId("layers-sheet");
    await expect(sheet.getByRole("switch", { name: "Angin" })).toBeChecked();
    await expect(
      sheet.getByRole("switch", { name: "Taburan IPU" }),
    ).not.toBeChecked();
    await expect(page.getByTestId("layers-info")).toHaveCount(0);
    await sheet.getByRole("button", { name: "Tentang lapisan peta" }).click();
    await expect(page.getByTestId("layers-info")).toContainText("850 hPa");
    const results = await new AxeBuilder({ page })
      .include("[data-testid=layers-sheet]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("skrin penuh: ✕ dan butang kembali menutupnya", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/lokasi");
    const frame = page.getByTestId("map-frame");
    await page.getByRole("button", { name: "Skrin penuh" }).click();
    await expect(frame).toHaveAttribute("data-full", "");
    const viewport = page.viewportSize()!;
    await expect
      .poll(async () => (await frame.boundingBox())?.height)
      .toBe(viewport.height);
    await page.getByRole("button", { name: "Keluar skrin penuh" }).click();
    await expect(frame).not.toHaveAttribute("data-full");
    await expect(page).toHaveURL(/\/lokasi$/);

    await page.getByRole("button", { name: "Skrin penuh" }).click();
    await expect(frame).toHaveAttribute("data-full", "");
    await page.goBack();
    await expect(frame).not.toHaveAttribute("data-full");
    await expect(page).toHaveURL(/\/lokasi$/);
  });

  test("Tukar membuka helaian; kegemaran GPS memaparkan negeri", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem("hezy:prefs:v1")) return;
      const gps = {
        id: "gps",
        name: "Shah Alam",
        detail: "Lokasi semasa",
        lat: 3.07,
        lon: 101.52,
        source: "gps",
      };
      localStorage.setItem(
        "hezy:prefs:v1",
        JSON.stringify({
          current: gps,
          favourites: [gps],
          profile: "umum",
          theme: "system",
        }),
      );
    });
    await page.goto("/lokasi#senarai");
    // Kegemaran dari GPS: negeri, bukan "Lokasi semasa" (tanda SEMASA sudah cukup).
    await expect(page.getByText("SEMASA", { exact: true })).toBeVisible();
    await expect(page.getByText("Lokasi semasa", { exact: true })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Tukar" }).click();
    const sheet = page.getByTestId("change-sheet");
    await expect(
      sheet.getByRole("button", { name: "Guna lokasi saya" }),
    ).toBeVisible();
    await sheet.getByLabel("Cari kawasan atau negeri").fill("klang");
    await sheet.getByRole("button", { name: /Klang/ }).first().click();
    await expect(sheet).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /^Klang/ }).first(),
    ).toBeVisible();
  });
});

test.describe("Tentang Hezy v0.7.9", () => {
  test("kad Tentang: apa yang baharu, kongsi, maklum balas, kredit", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await seedLocation(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined });
    });
    await page.goto("/tetapan");
    const about = page.getByRole("region", { name: "Hezy" });
    await expect(about).toContainText(/Versi \d+\.\d+\.\d+/);

    await about.getByRole("button", { name: /Apa yang baharu/ }).click();
    const sheet = page.getByTestId("whats-new");
    const version = (await about
      .getByText(/^Versi \d+\.\d+\.\d+$/)
      .textContent())!.replace("Versi ", "");
    await expect(sheet.locator("li").first()).toContainText(version);
    // Tiga keluaran terkini sahaja (v0.7.14).
    await expect(sheet.locator("ol > li")).toHaveCount(3);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);

    // Tanpa Web Share: pautan disalin.
    await about.getByRole("button", { name: "Kongsi Hezy" }).click();
    await expect(about.getByRole("status")).toHaveText("Pautan disalin");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      "https://hezy.my",
    );

    const mail = about.getByRole("link", { name: "Hantar maklum balas" });
    await expect(mail).toHaveAttribute(
      "href",
      new RegExp(`^mailto:oyendevlab@gmail\\.com\\?subject=.*${version}`),
    );

    const credit = page.getByRole("region", { name: "Pembangun" });
    await expect(credit).toContainText("Syafiq");
    await expect(credit).toContainText("Learn. Build. Repeat");
    await expect(credit.getByRole("img", { name: "Syafiq" })).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include("[aria-labelledby=tentang-hezy]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

test.describe("Privasi dan penafian v0.7.12", () => {
  test("skrin alu-aluan: pautan Privasi dan Penafian membuka helaian", async ({
    page,
  }) => {
    await page.goto("/");
    const legal = page.getByTestId("welcome-legal");
    await expect(legal).toContainText("Dengan meneruskan, anda bersetuju");
    await legal.getByRole("button", { name: "Penafian" }).click();
    const disclaimer = page.getByTestId("disclaimer-sheet");
    await expect(disclaimer).toContainText("bukan aplikasi rasmi");
    await expect(disclaimer).toContainText("bukan nasihat perubatan");
    await page.keyboard.press("Escape");
    await expect(disclaimer).toHaveCount(0);
    await legal.getByRole("button", { name: "Privasi" }).click();
    const privacy = page.getByTestId("privacy-sheet");
    await expect(privacy).toContainText("Tiada akaun");
    await privacy
      .getByRole("link", { name: "Baca dasar privasi penuh" })
      .click();
    await expect(page).toHaveURL(/\/privasi$/);
  });

  test("Tetapan: Penafian dalam kad Tentang", async ({ page }) => {
    await seedLocation(page);
    await page.goto("/tetapan");
    await page
      .getByRole("region", { name: "Hezy" })
      .getByRole("button", { name: "Penafian" })
      .click();
    await expect(page.getByTestId("disclaimer-sheet")).toContainText(
      "Status sekolah hanya panduan",
    );
  });
});

test.describe("Kad tanah tinggi v0.8.12", () => {
  test("anggaran dengan sebab dan stesen terdekat kecil; perubahan dalam ⓘ", async ({
    page,
  }) => {
    await seedLocation(page);
    await page.route("**/api/aqi?**", (route) =>
      route.fulfill({
        json: {
          ...fakeReading(null),
          current: {
            time: "2026-10-11T10:00",
            ipu: 75,
            category: "sederhana",
            label: "Sederhana",
            emergency: false,
            pm25Average: 43.6,
          },
          change3h: -1,
          spatial: {
            stations: 5,
            nearestName: "Tasek Ipoh",
            nearestKm: 34,
            modelIpu: 55,
          },
          highland: {
            name: "Cameron Highlands",
            elevationM: 1400,
            station: { name: "Tasek Ipoh", km: 34, ipu: 90 },
          },
        },
      }),
    );
    await page.goto("/");
    await expect(
      page.getByText("Anggaran · tanah tinggi").filter({ visible: true }),
    ).toBeVisible();
    const line = page.getByTestId("highland-line").filter({ visible: true });
    await expect(line).toContainText("Tiada stesen APIMS di tanah tinggi");
    await expect(line).toContainText("Terdekat: Tasek Ipoh");
    await expect(line).toContainText("90");
    await expect(line).toContainText("34 km, tanah rendah");
    await expect(page.getByText(/3 jam lalu/)).toHaveCount(0);

    await page
      .getByRole("button", { name: "Butiran sumber bacaan" })
      .filter({ visible: true })
      .click();
    const sheet = page.getByRole("dialog", { name: "Sumber bacaan" });
    await expect(sheet).toContainText(
      "Cameron Highlands, tanah tinggi ~1,400 m",
    );
    await expect(sheet).toContainText("IPU 55 sebelum pembetulan");
    await expect(sheet).toContainText("Turun 1 berbanding 3 jam lalu");
    await expect(sheet).toContainText("terdekat Tasek Ipoh, IPU 90");
  });
});
