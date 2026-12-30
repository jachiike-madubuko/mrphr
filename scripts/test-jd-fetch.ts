import { isBlockedAddress } from "../src/lib/jd-fetch";

const blocked = [
  "127.0.0.1",
  "10.0.0.8",
  "192.168.1.1",
  "172.16.0.1",
  "169.254.169.254",
  "0.0.0.0",
  "::1",
  "::",
  "fc00::1",
  "fe80::1",
  "::ffff:127.0.0.1",
  "::ffff:169.254.169.254",
  "::ffff:7f00:1",
  "0:0:0:0:0:ffff:192.168.0.1",
  "[::ffff:127.0.0.1]",
];

const allowed = ["1.1.1.1", "8.8.8.8", "198.18.128.11", "2606:4700:4700::1111"];

for (const ip of blocked) {
  if (!isBlockedAddress(ip)) throw new Error(`expected blocked: ${ip}`);
}
for (const ip of allowed) {
  if (isBlockedAddress(ip)) throw new Error(`expected allowed: ${ip}`);
}
console.log("jd fetch address checks ok");
