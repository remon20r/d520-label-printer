// Web Bluetooth for the Android app.
// Android's WebView has no navigator.bluetooth, so this file provides the parts
// of it the printer page uses, on top of the native Capacitor Bluetooth LE plugin.
import { BleClient } from '@capacitor-community/bluetooth-le';

const BASE = '-0000-1000-8000-00805f9b34fb';
const full = (u) => {
  if (typeof u === 'number') u = u.toString(16);
  u = String(u).toLowerCase();
  if (/^[0-9a-f]{4}$/.test(u)) return '0000' + u + BASE;
  if (/^[0-9a-f]{8}$/.test(u)) return u + BASE;
  return u;
};
const toDV = (v) => {
  if (v instanceof DataView) return v;
  if (v instanceof ArrayBuffer) return new DataView(v);
  if (ArrayBuffer.isView(v)) return new DataView(v.buffer, v.byteOffset, v.byteLength);
  return new DataView(new Uint8Array(v).buffer);
};
const domErr = (e, fallbackName) => {
  const msg = (e && (e.message || e.errorMessage)) || String(e);
  const err = new Error(msg);
  err.name = /cancel/i.test(msg) ? 'NotFoundError' : (fallbackName || 'NetworkError');
  return err;
};

let ready = null;
const init = () => (ready = ready || BleClient.initialize({ androidNeverForLocation: true }).catch((e) => { ready = null; throw domErr(e, 'NotAllowedError'); }));

class Characteristic extends EventTarget {
  constructor(service, c) {
    super();
    this.service = service;
    this.uuid = full(c.uuid);
    const p = c.properties || {};
    this.properties = {
      broadcast: !!p.broadcast, read: !!p.read, write: !!p.write,
      writeWithoutResponse: !!p.writeWithoutResponse, notify: !!p.notify, indicate: !!p.indicate,
      authenticatedSignedWrites: !!p.authenticatedSignedWrites, reliableWrite: !!p.reliableWrite,
      writableAuxiliaries: !!p.writableAuxiliaries
    };
    this.value = null;
  }
  get _ids() { return [this.service.device.id, this.service.uuid, this.uuid]; }
  async startNotifications() {
    try {
      await BleClient.startNotifications(...this._ids, (dv) => {
        this.value = dv;
        this.dispatchEvent(new Event('characteristicvaluechanged'));
      });
    } catch (e) { throw domErr(e); }
    return this;
  }
  async stopNotifications() { try { await BleClient.stopNotifications(...this._ids); } catch (e) {} return this; }
  async readValue() { try { this.value = await BleClient.read(...this._ids); return this.value; } catch (e) { throw domErr(e); } }
  async writeValueWithoutResponse(v) { try { await BleClient.writeWithoutResponse(...this._ids, toDV(v)); } catch (e) { throw domErr(e); } }
  async writeValueWithResponse(v) { try { await BleClient.write(...this._ids, toDV(v)); } catch (e) { throw domErr(e); } }
  writeValue(v) { return this.properties.write ? this.writeValueWithResponse(v) : this.writeValueWithoutResponse(v); }
}

class Service {
  constructor(device, s) {
    this.device = device; this.uuid = full(s.uuid); this.isPrimary = true;
    this._chars = (s.characteristics || []).map((c) => new Characteristic(this, c));
  }
  async getCharacteristics(uuid) {
    if (uuid === undefined) return this._chars;
    const list = this._chars.filter((c) => c.uuid === full(uuid));
    if (!list.length) { const e = new Error('No characteristic ' + uuid); e.name = 'NotFoundError'; throw e; }
    return list;
  }
  async getCharacteristic(uuid) { return (await this.getCharacteristics(uuid))[0]; }
}

class Gatt {
  constructor(device) { this.device = device; this.connected = false; this._services = null; }
  async connect() {
    await init();
    try {
      await BleClient.connect(this.device.id, () => {
        this.connected = false; this._services = null;
        this.device.dispatchEvent(new Event('gattserverdisconnected'));
      }, { timeout: 12000 });
    } catch (e) { throw domErr(e); }
    this.connected = true; this._services = null;
    return this;
  }
  disconnect() { BleClient.disconnect(this.device.id).catch(() => {}); }
  async getPrimaryServices(uuid) {
    if (!this._services) {
      try { this._services = (await BleClient.getServices(this.device.id)).map((s) => new Service(this.device, s)); }
      catch (e) { throw domErr(e); }
    }
    if (uuid === undefined) return this._services;
    const list = this._services.filter((s) => s.uuid === full(uuid));
    if (!list.length) { const e = new Error('No service ' + uuid); e.name = 'NotFoundError'; throw e; }
    return list;
  }
  async getPrimaryService(uuid) { return (await this.getPrimaryServices(uuid))[0]; }
}

class Device extends EventTarget {
  constructor(d) { super(); this.id = d.deviceId; this.name = d.name || ''; this.gatt = new Gatt(this); }
  async watchAdvertisements() {}
}

const cache = new Map();
const wrap = (d) => { if (!cache.has(d.deviceId)) cache.set(d.deviceId, new Device(d)); const x = cache.get(d.deviceId); if (d.name) x.name = d.name; return x; };

const bluetooth = {
  async getAvailability() { try { await init(); return await BleClient.isEnabled(); } catch (e) { return false; } },
  async requestDevice(opts = {}) {
    await init();
    if (!(await BleClient.isEnabled().catch(() => true))) {
      try { await BleClient.requestEnable(); } catch (e) {}
    }
    const o = {};
    if (!opts.acceptAllDevices && opts.filters && opts.filters.length) {
      const f = opts.filters[0];
      if (f.namePrefix) o.namePrefix = f.namePrefix;
      if (f.name) o.name = f.name;
      if (f.services) o.services = f.services.map(full);
    }
    try { return wrap(await BleClient.requestDevice(o)); }
    catch (e) { throw domErr(e, 'NotFoundError'); }
  },
  async getDevices() {
    let saved = ''; try { saved = localStorage.getItem('d520dev') || ''; } catch (e) {}
    if (!saved) return [];
    try { await init(); return (await BleClient.getDevices([saved])).map(wrap); } catch (e) { return []; }
  }
};

try {
  Object.defineProperty(navigator, 'bluetooth', { value: bluetooth, configurable: true });
} catch (e) { navigator.bluetooth = bluetooth; }
