const encoder = new TextEncoder();

export async function sealFiscalPassword(password: string, empresaId: string, encodedKey: string) {
  if (!password || password.length > 1024) throw new Error("Senha do certificado invalida.");
  const keyBytes = Uint8Array.from(atob(encodedKey), (character) => character.charCodeAt(0));
  if (keyBytes.length !== 32) throw new Error("Chave de criptografia fiscal invalida.");
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(empresaId) }, key, encoder.encode(password)
  );
  return `v1:${btoa(String.fromCharCode(...iv))}:${btoa(String.fromCharCode(...new Uint8Array(ciphertext)))}`;
}

export async function openFiscalPassword(sealed: string, empresaId: string, encodedKey: string) {
  const [version, encodedIv, encodedCiphertext] = sealed.split(":");
  if (version !== "v1" || !encodedIv || !encodedCiphertext) throw new Error("Credencial fiscal invalida.");
  const keyBytes = Uint8Array.from(atob(encodedKey), (character) => character.charCodeAt(0));
  const iv = Uint8Array.from(atob(encodedIv), (character) => character.charCodeAt(0));
  if (keyBytes.length !== 32 || iv.length !== 12) throw new Error("Credencial fiscal invalida.");
  const ciphertext = Uint8Array.from(atob(encodedCiphertext), (character) => character.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(empresaId) }, key, ciphertext
  );
  return new TextDecoder().decode(plain);
}

export async function certificateSha256(bytes: Uint8Array) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function assertPfxUpload(filename: string, bytes: Uint8Array) {
  if (!/\.(pfx|p12)$/i.test(filename) || bytes.length < 128 || bytes.length > 1048576 || bytes[0] !== 0x30) {
    throw new Error("Selecione um certificado A1 .pfx ou .p12 de ate 1 MB.");
  }
}
