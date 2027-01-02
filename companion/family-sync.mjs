import { ask } from "./ui.mjs";
import { check } from "./data.mjs";
import { secret } from "./share.mjs";
import {
  connectFamily,
  newDevice,
  grantHash,
  inviteUrl,
} from "./family-wire.mjs";
import {
  projectFamily,
  normalize,
  combine,
  applyFamily,
  identify,
} from "./family-data.mjs";
import {
  pullCatalog,
  publishCatalog,
  mergeCatalog,
} from "./family-catalog.mjs";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const canApply = () =>
  !document.querySelector("dialog[open]:not(.tour,.family-dialog)") &&
  !document.activeElement?.matches("main input, main textarea, main select");
export function describe(e) {
  if (!navigator.onLine)
    return "Ei verkkoyhteyttä · muutokset säilyvät laitteella";
  if (e?.name === "QuotaExceededError")
    return "Tallennustila loppui. Vapauta tilaa ja yritä uudelleen.";
  if (e?.name === "OperationError")
    return "Perheen tietoja ei voitu avata. Tarkista kutsu.";
  if (e?.name === "TypeError" || e?.name === "TimeoutError")
    return "Yhteys katkesi. Yritetään uudelleen.";
  return e?.message || "Yritä uudelleen.";
}
export class FamilySync {
  constructor(hooks) {
    Object.assign(this, hooks);
    this.events = [];
    this.members = [];
    this.epoch = 0;
    this.catalog = { rev: 0 };
    this.status = "Yhdistetään";
    this.lastActivity = Date.now();
  }
  async start() {
    this.config = await this.db.get("family");
    if (this.config) {
      this.wire = await connectFamily(this.config);
      this.base = await this.db.get("familyBase");
      this.events = (await this.db.get("familyLog")) || [];
      this.catalog = (await this.db.get("familyCatalog")) || { rev: 0 };
      this.dirty = true;
      this.catDirty =
        this.base.scope.catalog && !!(await this.db.get("familyCatalogDirty"));
      this.schedule(0);
    }
    const wake = () => {
      this.notify();
      if (!document.hidden) {
        this.lastActivity = Date.now();
        this.retryCat = 0;
        this.schedule(0);
      }
    };
    window.addEventListener("online", wake);
    window.addEventListener("offline", wake);
    document.addEventListener("visibilitychange", wake);
    document.addEventListener(
      "close",
      () => {
        if (this.waiting) this.schedule(50);
      },
      true,
    );
    document.addEventListener(
      "pointerdown",
      () => {
        this.lastActivity = Date.now();
      },
      { passive: true },
    );
  }
  schedule(ms) {
    clearTimeout(this.timer);
    if (this.config && !this.revoked && !this.ending)
      this.timer = setTimeout(() => this.sync(), ms);
  }
  changed(catalog = false) {
    if (!this.config) return;
    this.dirty = true;
    this.epoch++;
    this.lastActivity = Date.now();
    if (catalog && this.base.scope.catalog) this.catDirty = true;
    this.status = "Odottaa lähetystä";
    this.notify();
    this.schedule(250);
  }
  log(msg) {
    this.events = [{ time: Date.now(), msg }, ...this.events].slice(0, 30);
  }
  async activate(name, device, scope, invite, mergeLocal) {
    check(
      !this.config && !this.activating && !this.blocked(),
      "Odota tallennuksen päättymistä.",
    );
    this.activating = true;
    let cleanup;
    try {
      check(device.trim() && device.length <= 40, "Anna laitteen nimi.");
      const cfg = newDevice(device.trim(), invite),
        wire = await connectFamily(cfg);
      cfg.priorShares = !!this.legacy().length;
      const old = this.state(),
        source = structuredClone(old);
      identify(source);
      const label = await wire.label(cfg.name);
      let base,
        next = source;
      if (invite) {
        await wire.api("join", {
          device: cfg.device,
          label,
          grant: await grantHash(invite.ticket),
        });
        cleanup = () => wire.api("remove", { device: cfg.device });
        const remote = await wire.read("state");
        const doc = normalize(remote.value);
        scope = doc.scope;
        base = { rev: remote.rev, ...doc };
        let data = doc.data;
        if (mergeLocal && scope.history)
          check(
            await ask(
              "Perhe jakaa ostohistorian. Yhdistetäänkö myös tämän laitteen aiempi ostohistoria?",
            ),
            "Liittyminen peruttu. Pyydä uusi kutsu.",
          );
        if (mergeLocal) {
          const local = projectFamily(source, scope);
          local.lists = local.lists.filter(
            (l) => l.items.length || l.groups.length,
          );
          data = combine({}, local, data, scope).data;
        }
        next = applyFamily(source, data);
      } else {
        check(name.trim() && name.length <= 60, "Anna perheelle nimi.");
        const doc = {
          v: source.archives?.length ? 2 : 1,
          name: name.trim(),
          scope,
          data: projectFamily(source, scope),
          author: cfg.name,
        };
        await wire.api("create", {
          device: cfg.device,
          label,
          cipher: await wire.seal("state/1", doc),
        });
        cleanup = () => wire.api("delete");
        base = { rev: 1, ...doc };
      }
      const catDirty = scope.catalog && !invite;
      this.events = [];
      this.log(invite ? "Liityttiin perheeseen" : "Perhe luotu");
      await this.db.put({
        family: cfg,
        familyBase: base,
        familyLog: this.events,
        state: next,
        familyBefore: old,
        familyBeforeCatalog: scope.catalog ? this.products() : null,
        familyRecovery: null,
        familyCatalog: null,
        familyCatalogDirty: !!catDirty,
        familyLegacy: this.legacy(),
        connections: [],
        connection: null,
      });
      cleanup = null;
      Object.assign(this, {
        config: cfg,
        wire,
        base,
        catDirty,
        catalog: { rev: 0 },
        dirty: true,
        revoked: false,
        ending: false,
        error: "",
        catError: "",
        members: [],
        stamp: 0,
      });
      this.install(next, null, true);
      this.notify();
      this.schedule(0);
    } catch (e) {
      if (cleanup) await cleanup().catch(() => {});
      throw e;
    } finally {
      this.activating = false;
    }
  }
  async invite() {
    const ticket = secret();
    await this.wire.api("invite", { grant: await grantHash(ticket) });
    return inviteUrl(this.config, ticket);
  }
  async rename(name) {
    check(name.trim() && name.length <= 40, "Anna laitteen nimi.");
    const wire = this.wire;
    await wire.api("rename", { label: await wire.label(name.trim()) });
    this.config.name = name.trim();
    await this.db.put({ family: this.config });
    this.schedule(0);
  }
  async disconnect(restore) {
    if (!this.config || this.ending) return;
    this.ending = true;
    clearTimeout(this.timer);
    try {
      // Opening the dashboard starts a poll. Drain it before clearing the
      // connection so a late reply cannot restore state after disconnect.
      await this.busy;
      const cfg = this.config;
      const legacy = (await this.db.get("familyLegacy")) || [];
      const before =
        restore || legacy.length ? await this.db.get("familyBefore") : null;
      const catalog = before ? await this.db.get("familyBeforeCatalog") : null;
      if (!this.revoked)
        await this.wire.api(cfg.admin ? "delete" : "remove", {
          device: cfg.device,
        });
      this.revoked = true;
      await this.db.put({
        family: null,
        familyBase: null,
        familyCatalog: null,
        familyCatalogDirty: false,
        familyLegacy: null,
        connections: legacy,
        familyLog: [],
        previous: this.state(),
        ...(before ? { state: before } : {}),
        ...(catalog
          ? { catalogue: catalog, previousCatalogue: this.products() }
          : {}),
        familyBefore: null,
        familyBeforeCatalog: null,
      });
      this.config = null;
      await this.db.pruneParts(new Set());
      location.reload();
    } finally {
      this.ending = false;
      if (this.config) this.schedule(2000);
    }
  }
  async updateMembers(members) {
    if (same(members, this.rawMembers)) return;
    const decoded = await Promise.all(
      members.map(async (r) => ({
        device: r.device,
        admin: !!r.admin,
        name: String(
          await this.wire.open("name/" + r.device, r.label, 512),
        ).slice(0, 40),
      })),
    );
    this.members = decoded;
    this.rawMembers = members;
  }
  async sync() {
    if (!this.config || this.revoked || this.ending) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    if (document.hidden || !navigator.onLine) {
      this.notify();
      return;
    }
    let finished;
    this.busy = new Promise((resolve) => {
      finished = resolve;
    });
    this.again = false;
    let delay = Date.now() - this.lastActivity < 120000 ? 2300 : 12000;
    try {
      const wire = this.wire;
      const info = await wire.api("poll");
      await this.updateMembers(info.members);
      check(info.state >= this.base.rev, "Perheen versio on vanhentunut.");
      this.waiting = false;
      if (info.state > this.base.rev) {
        if (!canApply() || this.blocked()) {
          this.waiting = true;
          this.status = "Päivitys odottaa muokkauksen päättymistä";
          return;
        }
        const remote = await wire.read("state");
        if (!canApply() || this.blocked()) {
          this.waiting = true;
          return;
        }
        const doc = normalize(remote.value);
        check(
          same(doc.scope, this.base.scope),
          "Perheen asetukset ovat muuttuneet.",
        );
        const state = this.state(),
          local = projectFamily(state, doc.scope);
        const result = combine(this.base.data, local, doc.data, doc.scope);
        const next = applyFamily(state, result.data);
        const base = { rev: remote.rev, ...doc };
        const epoch = this.epoch;
        this.log(
          (result.conflict
            ? "Ristiriita · oma versio tallessa"
            : "Päivitetty") +
            " · " +
            doc.author,
        );
        const backup = result.conflict ? { familyRecovery: state } : {};
        await this.db.put({
          state: next,
          familyBase: base,
          previous: state,
          familyLog: this.events,
          ...backup,
        });
        if (epoch !== this.epoch || !canApply() || this.blocked()) {
          // A newer save may be queued behind the transaction. Reconcile again
          // against the old base, including any edits made during the write.
          await this.db.put({ state: this.state(), familyBase: this.base });
          this.again = true;
          return;
        }
        this.base = base;
        this.dirty = true;
        this.lastActivity = Date.now();
        this.install(next);
        if (result.conflict)
          this.warn(
            "Samanaikainen muutos. Oma versio on palautettavissa Perhe-näkymässä.",
          );
      }
      if (this.dirty && !this.blocked()) {
        const epoch = this.epoch;
        const data = projectFamily(this.state(), this.base.scope);
        if (!same(data, this.base.data)) {
          const { v, name, scope } = this.base;
          // Older clients must update before writing a list that has an archive.
          const doc = {
            v: data.archives.length ? 2 : v,
            name,
            scope,
            data,
            author: this.config.name,
          };
          const rev = await wire.commit("state", this.base.rev, doc);
          const base = { ...doc, rev };
          this.log("Muutokset lähetetty");
          await this.db.put({ familyBase: base, familyLog: this.events });
          this.base = base;
        }
        if (this.epoch === epoch) this.dirty = false;
      }
      this.error = "";
      this.stamp = Date.now();
      this.status = this.dirty ? "Odottaa lähetystä" : "Ajan tasalla";
      if (this.base.scope.catalog && !info.catalog && !this.config.admin)
        this.status = "Odotetaan ensimmäistä luetteloa";
      if (
        this.base.scope.catalog &&
        (info.catalog || this.config.admin) &&
        !this.transferring &&
        (this.catDirty || info.catalog > this.catalog.rev) &&
        Date.now() >= (this.retryCat || 0)
      ) {
        if (
          info.catalog > this.catalog.rev &&
          (!canApply() || this.blocked())
        ) {
          this.waiting = true;
          this.status = "Luettelo odottaa muokkauksen päättymistä";
        } else this.transfer(info.catalog);
      }
    } catch (e) {
      if (e.status === 403) this.revoked = true;
      this.error = describe(e);
      delay = e.status === 409 ? 350 : e.status === 429 ? 60000 : 10000;
    } finally {
      this.busy = null;
      finished();
      this.notify();
      this.schedule(this.again ? 150 : delay);
    }
  }
  async transfer(revision) {
    const wire = this.wire,
      c = this.products();
    this.transferring = true;
    this.catError = "";
    const valid = () =>
      navigator.onLine &&
      !this.ending &&
      this.wire === wire &&
      this.config &&
      !this.revoked &&
      c === this.products();
    const report = (action, n, total) => {
      check(valid(), "Luettelo vaihtui. Jatketaan hetken kuluttua.");
      this.progress = { action, n, total };
      this.notify();
    };
    try {
      if (revision > this.catalog.rev) {
        const remote = await wire.read("catalog");
        const incoming = await pullCatalog(this.db, wire, remote.value, report);
        let catalog = incoming,
          dirty = false,
          conflict = false;
        if (this.catDirty && this.catalog.manifest) {
          const original = await pullCatalog(
            this.db,
            wire,
            this.catalog.manifest,
            report,
            true,
          );
          ({ catalog, dirty, conflict } = mergeCatalog(original, c, incoming));
        }
        if (!valid() || !canApply() || this.blocked()) {
          this.waiting = true;
          return;
        }
        const marker = { manifest: remote.value, rev: remote.rev };
        this.log(
          conflict
            ? "Luetteloristiriita · vanha luettelo tallessa"
            : "Luettelo vastaanotettu",
        );
        await this.db.put({
          previousCatalogue: c,
          catalogue: catalog,
          familyCatalog: marker,
          familyCatalogDirty: dirty,
          familyLog: this.events,
        });
        this.catalog = marker;
        this.catDirty = dirty;
        this.install(null, catalog);
        if (conflict)
          this.warn(
            "Tarkista ristiriitaiset tuotteet. Edellinen luettelo on tallessa.",
          );
      } else if (this.catDirty) {
        const marker = await publishCatalog(
          this.db,
          wire,
          c,
          this.catalog.rev,
          report,
        );
        if (!valid()) return;
        this.log("Luettelo lähetetty");
        await this.db.put({
          familyCatalog: marker,
          familyCatalogDirty: false,
          familyLog: this.events,
        });
        this.catalog = marker;
        this.catDirty = false;
      }
      if (!this.ending && !this.revoked && this.catalog.manifest)
        await this.db.pruneParts(new Set(this.catalog.manifest.parts));
    } catch (e) {
      this.catError = describe(e);
      this.retryCat =
        Date.now() +
        (e.status === 429 ? 60000 : e.status === 409 ? 1000 : 12000);
    } finally {
      this.transferring = false;
      this.progress = null;
      this.notify();
    }
  }
}
