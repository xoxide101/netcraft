// Build a small capture file for the tests: one TCP session and one DNS
// question, in real Ethernet, IPv4 and TCP/UDP frames. Node only; it writes a
// .pcap and prints where it went.
//
//   node tools/make-test-pcap.mjs [out.pcap]
//
// The capture holds four frames:
//   10.0.0.5:51515 -> 192.168.1.1:80    TCP SYN
//   192.168.1.1:80 -> 10.0.0.5:51515    TCP SYN, ACK
//   10.0.0.5:40100  -> 192.168.1.1:53   UDP DNS question
//   192.168.1.1:53  -> 10.0.0.5:40100   UDP DNS answer
import { writeFileSync } from 'node:fs';

const hex = (s) => Buffer.from(s.replace(/[:.\s]/g, ''), 'hex');
const ip = (s) => Buffer.from(s.split('.').map(Number));

function sum(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i += 2) s += (buf[i] << 8) | (buf[i + 1] || 0);
  while (s >> 16) s = (s & 0xffff) + (s >> 16);
  return (~s) & 0xffff;
}

const ETH_A = hex('00163e112233');
const ETH_B = hex('00163e445566');

function ethernet(src, dst) {
  const b = Buffer.alloc(14);
  dst.copy(b, 0);
  src.copy(b, 6);
  b.writeUInt16BE(0x0800, 12);
  return b;
}

function ipv4(src, dst, proto, payload) {
  const b = Buffer.alloc(20 + payload.length);
  b[0] = 0x45;
  b.writeUInt16BE(20 + payload.length, 2);
  b.writeUInt16BE(0x1234 + Math.floor(Math.random() * 1000), 4);
  b[8] = 64;
  b[9] = proto;
  ip(src).copy(b, 12);
  ip(dst).copy(b, 16);
  b.writeUInt16BE(sum(b.subarray(0, 20)), 10);
  payload.copy(b, 20);
  return b;
}

function tcp(src, dst, sport, dport, flags, seq) {
  const b = Buffer.alloc(20);
  b.writeUInt16BE(sport, 0);
  b.writeUInt16BE(dport, 2);
  b.writeUInt32BE(seq, 4);
  b.writeUInt32BE(0, 8);
  b[12] = 5 << 4;
  b[13] = flags;
  b.writeUInt16BE(64240, 14);
  // The checksum goes over a pseudo header, then the segment.
  const pseudo = Buffer.concat([ip(src), ip(dst), Buffer.from([0, 6, 0, 20])]);
  b.writeUInt16BE(sum(Buffer.concat([pseudo, b])), 16);
  return b;
}

function udp(src, dst, sport, dport, payload) {
  const b = Buffer.alloc(8 + payload.length);
  b.writeUInt16BE(sport, 0);
  b.writeUInt16BE(dport, 2);
  b.writeUInt16BE(8 + payload.length, 4);
  payload.copy(b, 8);
  const pseudo = Buffer.concat([ip(src), ip(dst), Buffer.from([0, 17, 0, 8 + payload.length])]);
  b.writeUInt16BE(sum(Buffer.concat([pseudo, b])), 6);
  return b;
}

// A DNS question for "printer.lan", type A.
function dnsQuestion(id) {
  const name = Buffer.from([7, ...Buffer.from('printer'), 3, ...Buffer.from('lan'), 0]);
  const b = Buffer.alloc(12 + name.length + 4);
  b.writeUInt16BE(id, 0);
  b.writeUInt16BE(0x0100, 2); // recursion wanted
  b.writeUInt16BE(1, 4);
  name.copy(b, 12);
  b.writeUInt16BE(1, 12 + name.length);
  b.writeUInt16BE(1, 14 + name.length);
  return b;
}

// A DNS answer for the same name, address 192.168.1.1.
function dnsAnswer(id) {
  const q = dnsQuestion(id);
  const head = Buffer.alloc(12);
  head.writeUInt16BE(id, 0);
  head.writeUInt16BE(0x8180, 2);
  head.writeUInt16BE(1, 4);
  head.writeUInt16BE(1, 6);
  const name = q.subarray(12, 12 + 17);
  const answer = Buffer.alloc(16);
  answer.writeUInt16BE(0xc00c, 0);
  answer.writeUInt16BE(1, 2);
  answer.writeUInt16BE(1, 4);
  answer.writeUInt32BE(60, 6);
  answer.writeUInt16BE(4, 10);
  ip('192.168.1.1').copy(answer, 12);
  return Buffer.concat([head, name, Buffer.from([0, 1, 0, 1]), answer]);
}

const frames = [
  Buffer.concat([ethernet(ETH_A, ETH_B), ipv4('10.0.0.5', '192.168.1.1', 6, tcp('10.0.0.5', '192.168.1.1', 51515, 80, 0x02, 1))]),
  Buffer.concat([ethernet(ETH_B, ETH_A), ipv4('192.168.1.1', '10.0.0.5', 6, tcp('192.168.1.1', '10.0.0.5', 80, 51515, 0x12, 1))]),
  Buffer.concat([ethernet(ETH_A, ETH_B), ipv4('10.0.0.5', '192.168.1.1', 17, udp('10.0.0.5', '192.168.1.1', 40100, 53, dnsQuestion(0x1234)))]),
  Buffer.concat([ethernet(ETH_B, ETH_A), ipv4('192.168.1.1', '10.0.0.5', 17, udp('192.168.1.1', '10.0.0.5', 53, 40100, dnsAnswer(0x1234)))]),
];

const head = Buffer.alloc(24);
head.writeUInt32LE(0xa1b2c3d4, 0); // magic, microsecond file
head.writeUInt16LE(2, 4);
head.writeUInt16LE(4, 6);
head.writeUInt32LE(65535, 16);
head.writeUInt32LE(1, 20); // Ethernet

const out = [head];
let at = 1_700_000_000;
for (const f of frames) {
  const rec = Buffer.alloc(16);
  rec.writeUInt32LE(at, 0);
  rec.writeUInt32LE(0, 4);
  rec.writeUInt32LE(f.length, 8);
  rec.writeUInt32LE(f.length, 12);
  at += 1;
  out.push(rec, f);
}

const path = process.argv[2] || 'shots/test.pcap';
writeFileSync(path, Buffer.concat(out));
console.log(`${frames.length} frames written to ${path} (${Buffer.concat(out).length} bytes)`);
