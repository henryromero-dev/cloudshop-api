import { beforeEach, describe, expect, it } from 'vitest';
import { SettingKey, SettingsRepository } from '../domain/settings.js';
import { SettingsService } from './settings.service.js';

class InMemorySettings extends SettingsRepository {
  public readonly values = new Map<string, string>();
  public readonly actors = new Map<string, string>();

  public async findAll() {
    return new Map(this.values);
  }
  public async upsert(key: SettingKey, value: string, actor: string) {
    this.values.set(key, value);
    this.actors.set(key, actor);
  }
  public async remove(key: SettingKey) {
    this.values.delete(key);
  }
}

describe('SettingsService', () => {
  let store: InMemorySettings;
  let service: SettingsService;

  beforeEach(() => {
    store = new InMemorySettings();
    service = new SettingsService(store, { rates: [], overCost: 5.99, freeFromEnabled: true, freeFrom: 75 });
  });

  it('starts with nothing set', async () => {
    expect(await service.get()).toEqual({ orderNotificationEmail: null });
    expect(await service.orderNotificationEmails()).toEqual([]);
  });

  it('saves several addresses typed with commas, tidied up and without repeats', async () => {
    const saved = await service.update(
      { orderNotificationEmail: ' owner@example.com,, Partner@example.com ; OWNER@example.com ' },
      'admin',
    );

    expect(saved).toEqual({ orderNotificationEmail: 'owner@example.com, Partner@example.com' });
    expect(await service.orderNotificationEmails()).toEqual(['owner@example.com', 'Partner@example.com']);
  });

  it('saves the trimmed value and records who changed it', async () => {
    const saved = await service.update(
      { orderNotificationEmail: '  owner@example.com ' },
      'admin',
    );

    expect(saved).toEqual({ orderNotificationEmail: 'owner@example.com' });
    expect(await service.orderNotificationEmails()).toEqual(['owner@example.com']);
    expect(store.actors.get(SettingKey.OrderNotificationEmail)).toBe('admin');
  });

  it('starts with no social link and keeps them apart from the other settings', async () => {
    expect(await service.socialLinks()).toEqual({ instagram: null, tiktok: null, facebook: null, pinterest: null });

    await service.update({ orderNotificationEmail: 'owner@example.com' }, 'admin');
    await service.updateSocialLinks({ instagram: 'https://instagram.com/baddies', tiktok: null, facebook: null, pinterest: null }, 'admin');

    expect(await service.orderNotificationEmails()).toEqual(['owner@example.com']);
    expect((await service.socialLinks()).instagram).toBe('https://instagram.com/baddies');
  });

  it('is off until an admin turns the under construction mode on, and off again clears it', async () => {
    expect(await service.maintenance()).toBe(false);

    expect(await service.updateMaintenance(true, 'admin')).toBe(true);
    expect(await service.maintenance()).toBe(true);
    expect(store.actors.get('site.maintenance')).toBe('admin');

    expect(await service.updateMaintenance(false, 'admin')).toBe(false);
    expect(store.values.has('site.maintenance')).toBe(false);
  });

  it('keeps the mode apart from the other settings', async () => {
    await service.update({ orderNotificationEmail: 'owner@example.com' }, 'admin');
    await service.updateMaintenance(true, 'admin');
    await service.update({ orderNotificationEmail: null }, 'admin');

    expect(await service.maintenance()).toBe(true);
  });

  it('trims the links, and clears a network that comes in blank', async () => {
    await service.updateSocialLinks({ instagram: ' https://instagram.com/a ', tiktok: 'https://tiktok.com/@a', facebook: null, pinterest: null }, 'admin');
    expect(store.values.get('social.instagram')).toBe('https://instagram.com/a');

    const links = await service.updateSocialLinks({ instagram: '   ', tiktok: 'https://tiktok.com/@a', facebook: null, pinterest: null }, 'admin');

    expect(links).toEqual({ instagram: null, tiktok: 'https://tiktok.com/@a', facebook: null, pinterest: null });
    expect(store.values.has('social.instagram')).toBe(false);
    expect(store.actors.get('social.tiktok')).toBe('admin');
  });

  it('goes back to "not set" when the value is cleared', async () => {
    await service.update({ orderNotificationEmail: 'owner@example.com' }, 'admin');

    await service.update({ orderNotificationEmail: null }, 'admin');
    expect(await service.orderNotificationEmails()).toEqual([]);

    await service.update({ orderNotificationEmail: 'owner@example.com' }, 'admin');
    await service.update({ orderNotificationEmail: '   ' }, 'admin');
    expect(store.values.size).toBe(0);
  });
});
