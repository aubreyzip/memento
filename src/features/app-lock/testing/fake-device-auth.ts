import type { AuthMethod, AuthResult, DeviceAuthPort, ScreenProtectionPort } from '../ports';

/** A device whose owner answers each system prompt with the next of `results`. */
export class FakeDeviceAuth implements DeviceAuthPort {
  available: AuthMethod = 'biometric';
  /** Answers in order; `success` when empty. */
  results: (AuthResult | Promise<AuthResult>)[] = [];
  readonly prompts: string[] = [];

  async method() {
    return this.available;
  }

  async authenticate(promptMessage: string) {
    this.prompts.push(promptMessage);
    return this.results.shift() ?? 'success';
  }
}

export class FakeScreenProtection implements ScreenProtectionPort {
  isProtected = false;

  async setProtected(on: boolean) {
    this.isProtected = on;
  }
}
