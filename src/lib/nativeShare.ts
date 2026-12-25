import { registerPlugin } from '@capacitor/core';

/** `images`: how many pictures (screenshots) were shared instead of a link. */
export type AndroidShare = { id: string; text?: string; checkpoint?: string; images?: number };

export const nativeShare = registerPlugin<{
  send(options: { text: string }): Promise<void>;
  /** Writes a calendar file and opens it in a calendar app, or in the share menu when there's none. */
  openCalendarFile(options: { ics: string; name: string }): Promise<{ opened: 'calendar' | 'share' }>;
  /** Opens the phone's share menu with one JPEG picture (base64, without the data: part). */
  sharePicture(options: { data: string; name: string }): Promise<void>;
  getShare(): Promise<Partial<AndroidShare>>;
  /** The shared screenshots, shrunk by the phone, as JPEG data links. */
  getImages(options: { id: string }): Promise<{ images: string[] }>;
  /** The public page of one Instagram profile, read by the phone (Instagram refuses our server). Rejects when it gets none. */
  readInstagramProfile(options: { handle: string }): Promise<{ html: string }>;
  /** The public page of one TikTok post, read by the phone (TikTok sometimes refuses our server). Rejects when it gets none. */
  readTikTokPost(options: { handle: string; kind: string; id: string }): Promise<{ html: string }>;
  remember(options: { id: string; value: string }): Promise<void>;
  dismiss(options: { id: string }): Promise<void>;
  openPlan(options: { id: string; value: string }): Promise<void>;
  takePlan(): Promise<{ value?: string }>;
  /** The address Google/Facebook sign-in came back to the app with, once. */
  takeAuth(): Promise<{ value?: string }>;
  /** An event link that opened the app (theunsaved://e/<id>), taken once. Live app only. */
  takeLink(): Promise<{ value?: string }>;
  working(options: { id: string; working: boolean }): Promise<void>;
  background(options: { id: string }): Promise<{ moved: boolean }>;
  ready(options: { id: string; found: boolean; saved?: boolean; notify?: boolean }): Promise<void>;
  addListener(event: 'incoming' | 'plan' | 'close' | 'auth' | 'link', listener: () => void): Promise<{ remove(): Promise<void> }>;
}>('UnsavedShare');
