import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { api } from "@/lib/api"
import { chatOutboxSnapshot, parseChatOutbox, putQueuedText } from "@/lib/chat-outbox"

const calls: RequestInit[] = []
beforeEach(() => {
  calls.length = 0
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
    calls.push(init)
    return Response.json({ sender_kind: "channel", id: "response" })
  }))
  vi.stubGlobal("localStorage",window.localStorage)
})
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals() })

test("queued signatures survive disconnection, not an account switch",()=>{
  const entry = { id:"x",chatId:"club",sendAs:"self" as const,createdAt:new Date().toISOString(),text:"Body",replyToId:null,effect:null }
  expect(putQueuedText("owner","x",entry)).toBe(true)
  expect(parseChatOutbox(chatOutboxSnapshot("owner"))["x"]).toEqual(entry)
  expect(parseChatOutbox(chatOutboxSnapshot("other"))).toEqual({})
  expect(parseChatOutbox(JSON.stringify({x:{...entry,sendAs:"invalid"}}))).toEqual({})
  expect(parseChatOutbox(JSON.stringify({x:{...entry,sendAs:undefined}})).x.text).toBe("Body")
})
test.each(["self","channel"] as const)("JSON and attachment APIs use the same signature %s", async mode=>{
  const result = await api.sendMessage("studio","Hi",null,null,undefined,"key",mode)
  expect(result.sender_kind).toBe("channel")
  await api.sendPoll("studio",{kind:"poll",question:"When?",options:["A","B"],multiple:false},null,mode)
  await api.sendSticker("studio","ok",null,mode)
  for(const request of calls) expect(JSON.parse(String(request.body)).send_as).toBe(mode)
  expect(JSON.parse(String(calls[0].body)).client_message_id).toBe("key")
  const data = new Blob(["test"],{type:"audio/mp4"})
  await api.sendVoice("studio",data,900,[0,3],null,mode)
  await api.sendRound("studio",data,900,null,mode)
  await api.sendMessageMedia("studio",data as File,"file",null,mode)
  expect(calls).toHaveLength(6)
  for(const request of calls.slice(3)) expect((request.body as FormData).get("send_as")).toBe(mode)
})
test("ordinary conversations do not opt into channel authorship", async()=>{
  await api.sendMessage("peer","Hi")
  expect(JSON.parse(String(calls[0].body))).not.toHaveProperty("send_as")
})
