import os from "node:os";

export function getLanAddresses(): string[] {
  const candidates: Array<{ address: string; priority: number }> = [];
  const seen = new Set<string>();
  const interfaces = os.networkInterfaces();

  for (const [name, values] of Object.entries(interfaces)) {
    for (const item of values || []) {
      if (item.family !== "IPv4" || item.internal || seen.has(item.address)) continue;
      if (item.address.startsWith("169.254.") || item.address.startsWith("198.18.") || item.address.startsWith("198.19.")) {
        continue;
      }
      seen.add(item.address);
      candidates.push({
        address: item.address,
        priority: addressPriority(name, item.address)
      });
    }
  }

  return candidates
    .sort((left, right) => left.priority - right.priority)
    .map((item) => item.address);
}

function addressPriority(interfaceName: string, address: string) {
  const virtualName = /vethernet|wsl|docker|vmware|virtualbox|vbox|hyper-v|zerotier|tailscale|clash|mihomo|tun/i.test(interfaceName);
  const virtualSubnet = address.startsWith("192.168.56.");
  const penalty = virtualName || virtualSubnet ? 10 : 0;

  if (address.startsWith("192.168.")) return 1 + penalty;
  if (address.startsWith("10.")) return 2 + penalty;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) return 3 + penalty;
  return 4 + penalty;
}
