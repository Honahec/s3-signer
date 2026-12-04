import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { rejectImplicitMethods } from "@/lib/http-methods";
import { recordPeerMutation, verifyProfilePeer } from "@/lib/profile-peer";
import { peerReadSchema, peerWriteSchema, readProfilePeer, writeProfilePeer } from "@/lib/profile-peer-operations";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

export async function GET(request: Request) {
  try {
    const { origin, account, payload } = await verifyProfilePeer(request);
    const data = await readProfilePeer(origin, account, peerReadSchema.parse(payload));
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const peer = await verifyProfilePeer(request);
    const input = peerWriteSchema.parse(peer.payload);
    await recordPeerMutation(peer);
    const data = await writeProfilePeer(peer.origin, peer.account, input);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
