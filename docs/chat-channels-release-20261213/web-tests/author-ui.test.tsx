import React, {act} from 'react'
import {createRoot} from 'react-dom/client'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {fireEvent,within} from '@testing-library/dom'
import {beforeEach,afterEach,test,expect,vi} from 'vitest'
import {ChatView} from '@/components/chats/chat-view'
const m = vi.hoisted(()=>({
  person:{id:"owner",username:"editor",display_name:"Editor"},
  room:{id:"broadcast",kind:"channel",is_group:true,title:"Updates",is_owner:true,can_publish:true},
  sendMessage:vi.fn(async (..._args:unknown[])=>({id:"message",chat_id:"broadcast",content:"hello",is_mine:true,sender_kind:"user"})),
  sendSticker:vi.fn(async (..._args:unknown[])=>({})),
  router:{push:vi.fn(),replace:vi.fn()},
  params:new URLSearchParams("chat=broadcast")
}))
vi.mock('@/lib/api',()=>({api:{chats:async()=>[m.room],messages:async()=>[],currentUser:async()=>m.person,sendMessage:m.sendMessage,sendSticker:m.sendSticker},ApiError:class extends Error{}}))
vi.mock('@/store/auth',()=>({useAuthStore:{getState:()=>({user:m.person})}}))
vi.mock('next/navigation',()=>({useRouter:()=>m.router,useSearchParams:()=>m.params}))
vi.mock('@/lib/i18n',()=>({useLocale:()=>({locale:"ru",t:(v:string)=>v})}))
vi.mock('@/components/ui/toast',()=>({useToast:()=>({notify:vi.fn()})}))
vi.mock('@/components/user-avatar',()=>({UserAvatar:()=>null}))
vi.mock('@/components/use-social-socket',()=>({useSocialEvents:()=>null}))
vi.mock('@/components/chats/use-chat-socket',()=>({
  useChatSocket:()=>({markRead:()=>{},notifyTyping:()=>{}}),mergeMessage:(list:unknown[])=>list
}))
vi.mock('@/components/chats/use-secret-chat',()=>({useSecretChat:(_:unknown,__:unknown,items:unknown[])=>({displayMessages:items,isSecret:false})}))
vi.mock('@/components/chats/use-secret-group',()=>({useSecretGroup:()=>({isSecretGroup:false})}))
vi.mock('@/components/chats/use-visual-viewport',()=>({useVisualViewportHeight:()=>{}}))
vi.mock('@/components/chats/message-composer',()=>({MessageComposer:({onSubmit,onSticker}:any)=><><button onClick={()=>onSubmit("hello")}>submit text</button><button onClick={()=>onSticker("rose")}>sticker</button></>}))
vi.mock('@/components/chats/chat-appearance-sheet',()=>({ChatAppearanceSheet:()=>null,ChatWallpaperSheet:()=>null}))
vi.mock('@/components/chats/report-sheets',()=>({ChatReportSheet:()=>null}))
vi.mock('@/components/chats/chat-gift-sheet',()=>({ChatGiftSheet:()=>null}))
vi.mock('@/components/chats/chat-info-panel',()=>({ChatInfoPanel:()=>null}))
vi.mock('@/components/chats/chat-list',()=>({ChatList:()=>null}))
vi.mock('@/components/chats/chat-menu',()=>({ChatMenu:()=>null}))
vi.mock('@/components/chats/forward-picker',()=>({ForwardPicker:()=>null}))
vi.mock('@/components/chats/message-thread',()=>({MessageThread:()=>null}))
vi.mock('@/components/chats/chat-channel-info',()=>({ChatChannelInfo:()=>null}))
vi.mock('@/components/chats/safety-number-sheet',()=>({SafetyNumberSheet:()=>null}))
let root:ReturnType<typeof createRoot>,client:QueryClient
const page=within(document.body)
const tick=()=>act(async()=>{await new Promise(r=>setTimeout(r,45))})
const click=(el:HTMLElement)=>act(async()=>{fireEvent.click(el)})
const select=(el:HTMLElement)=>act(async()=>{fireEvent.change(el,{target:{value:"self"}})})
beforeEach(()=>{
  vi.clearAllMocks()
  vi.stubGlobal("localStorage",window.localStorage)
  m.room.is_owner=true
  m.room.can_publish=true
  client=new QueryClient({defaultOptions:{queries:{retry:false}}})
  root=createRoot(document.body.appendChild(document.createElement('div')))
})
const show=async()=>{
  client.setQueryData(["me"],m.person)
  client.setQueryData(["chats"],[m.room])
  client.setQueryData(["messages","broadcast"],[])
  await act(async()=>root.render(<QueryClientProvider client={client}><ChatView/></QueryClientProvider>))
  await tick()
}
afterEach(async()=>{
  await act(async()=>root.unmount())
  client.clear()
  document.body.replaceChildren()
  localStorage.clear()
  vi.unstubAllGlobals()
})
test("owner defaults to channel and personal choice is used once",async()=>{
  await show()
  const author=page.getByLabelText("Отправить от имени") as HTMLSelectElement
  expect(author.value).toBe("channel")
  await select(author)
  expect(author.value).toBe("self")
  await click(page.getByText("submit text"))
  await tick()
  expect(m.sendMessage.mock.calls[0].at(-1)).toBe("self")
  expect(author.value).toBe("channel")
  await click(page.getByText("submit text"))
  await tick()
  expect(m.sendMessage.mock.calls[1].at(-1)).toBe("channel")
  await select(author)
  await click(page.getByText("sticker"))
  await tick()
  expect(m.sendSticker.mock.calls[0].at(-1)).toBe("self")
  expect(author.value).toBe("channel")
})
test("admin signs as the channel",async()=>{
  m.room.is_owner=false
  await show()
  expect(page.queryByLabelText("Отправить от имени")).toBeNull()
  await click(page.getByText("submit text"))
  await tick()
  expect(m.sendMessage.mock.calls[0].at(-1)).toBe("channel")
})
test("subscriber has neither a composer nor a personal option",async()=>{
  m.room.is_owner=false
  m.room.can_publish=false
  await show()
  expect(page.queryByLabelText("Отправить от имени")).toBeNull()
  expect(page.queryByText("submit text")).toBeNull()
})
