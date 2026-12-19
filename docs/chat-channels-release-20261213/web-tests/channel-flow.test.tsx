import React, {act} from 'react'
import {createRoot} from 'react-dom/client'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {fireEvent,within} from '@testing-library/dom'
import {beforeEach,afterEach,test,expect,vi} from 'vitest'
import {NewChatLauncher} from '@/components/chats/new-chat-launcher'
const m = vi.hoisted(()=>({
  push:vi.fn(),notify:vi.fn(),
  channelSlugAvailable:vi.fn(async (slug:string)=>({slug,available:true})),
  createCommunity:vi.fn(async (item)=>({...item,id:'comm-test'})),
  createChatChannel:vi.fn(async () => ({id:'ch-test',kind:'channel'})),
  chatChannelHandleAvailable:vi.fn(async (handle:string)=>({handle,available:handle !== 'taken'})),
  uploadChatChannelAvatar:vi.fn(async ()=>{throw Error('offline')})
}))
vi.mock('@/lib/api',()=>({api:m}))
vi.mock('next/navigation',()=>({useRouter:()=>({push:m.push})}))
vi.mock('@/lib/i18n',()=>({useLocale:()=>({t:(v:string)=>v})}))
vi.mock('@/components/ui/toast',()=>({useToast:()=>({notify:m.notify})}))
vi.mock('@/components/chats/people-picker',()=>({PeoplePicker:()=>null}))
vi.mock('@/components/user-avatar',()=>({UserAvatar:()=>null}))
const page=within(document.body)
const click=(el)=>act(async()=>{fireEvent.click(el)})
const fill=(el,value)=>act(async()=>{fireEvent.change(el,{target:{value}})})
const tick=(ms=25)=>act(async()=>{await new Promise(r=>setTimeout(r,ms))})
const radio=(n)=>document.querySelectorAll('input[name=channel-access]')[n]
let root,client
beforeEach(async(ctx)=>{
 vi.clearAllMocks()
 client=new QueryClient({defaultOptions:{queries:{retry:false}}})
 client.setQueryData(['chats'],[{id:'old'}])
 root=createRoot(document.body.appendChild(document.createElement('div')))
 if(ctx.task.name.startsWith('catalog')) return
 await act(async()=>{root.render(<QueryClientProvider client={client}><NewChatLauncher/></QueryClientProvider>)})
 await click(page.getByLabelText('New chat'))
 expect(page.queryByText('New community')).toBeNull()
 await click(page.getByText('New channel'))
 expect(page.getByText('Next').disabled).toBe(true)
 await fill(page.getByLabelText('Channel title'),' Studio ')
 await fill(page.getByLabelText('Description (optional)'),'Updates')
})
afterEach(async()=>{
 await act(async()=>root.unmount())
 client.clear()
 document.body.replaceChildren()
})
async function verify(handle:string|null){
 await click(page.getByText('Create'))
 await tick()
 expect(m.createChatChannel).toHaveBeenCalledTimes(1)
 expect(m.createChatChannel).toHaveBeenCalledWith({title:'Studio',description:'Updates',is_public:!!handle,handle})
 expect(m.push).toHaveBeenCalledWith('/chats?chat=ch-test',{scroll:false})
 expect(client.getQueryData(['chats'])).toEqual([{id:'ch-test',kind:'channel'},{id:'old'}])
}
test('private by default, returns directly to the chat',async()=>{
 await click(page.getByText('Next'))
 expect(radio(0).checked).toBe(true)
 expect(page.queryByPlaceholderText('gram_news')).toBeNull()
 await verify(null)
 expect(m.chatChannelHandleAvailable).not.toHaveBeenCalled()
})
test('public handle is normalized and rechecked for availability',async()=>{
 await click(page.getByText('Next'))
 await click(radio(1))
 const handle=page.getByPlaceholderText('gram_news')
 await fill(handle,'?bad')
 expect(page.getByText('Create').disabled).toBe(true)
 await fill(handle,'taken')
 await tick(360);await tick()
 expect(page.getByText('Address taken')).toBeTruthy()
 expect(page.getByText('Create').disabled).toBe(true)
 await fill(handle,'GRAM_Studio')
 await tick(360);await tick()
 expect(page.getByText('Address available')).toBeTruthy()
 await fill(handle,'GRAM_Studio2')
 expect(page.getByText('Create').disabled).toBe(true)
 await tick(360);await tick()
 await verify('gram_studio2')
})
test('switching back to private sends no address',async()=>{
 await click(page.getByText('Next'))
 await click(radio(1))
 await fill(page.getByPlaceholderText('gram_news'),'test_public')
 await click(radio(0))
 await click(page.getByLabelText('Back'))
 expect(page.getByLabelText('Channel title').value).toBe(' Studio ')
 await click(page.getByText('Next'))
 await verify(null)
})
test('server error keeps the form and does not navigate',async()=>{
 m.createChatChannel.mockRejectedValueOnce(new Error('Please retry'))
 await click(page.getByText('Next'))
 await click(page.getByText('Create'))
 await tick()
 expect(page.getByRole('alert').textContent).toBe('Please retry')
 expect(m.push).not.toHaveBeenCalled()
 expect(client.getQueryData(['chats'])).toEqual([{id:'old'}])
})

import {NewChannelDialog as CommunityDialog} from '@/components/communities/new-channel-dialog'
test('catalog opens a community, with its own address and post feed',async()=>{
 const done=vi.fn()
 await act(async()=>root.render(<QueryClientProvider client={client}><CommunityDialog open onOpenChange={done}/></QueryClientProvider>))
 expect(page.getByText('New community')).toBeTruthy()
 expect(page.queryByText('New channel')).toBeNull()
 await fill(page.getByLabelText('Community title'),'Studio')
 await fill(page.getByPlaceholderText('What is your community about?'),'Topics')
 expect(page.getByPlaceholderText('gramnews').value).toBe('studio')
 await tick(420);await tick()
 await click(page.getByText('Create community'))
 await tick()
 expect(m.channelSlugAvailable).toHaveBeenCalledWith('studio')
 expect(m.createCommunity).toHaveBeenCalledWith({slug:'studio',title:'Studio',description:'Topics',category:null})
 expect(m.push).toHaveBeenCalledWith('/c/studio')
 expect(m.createChatChannel).not.toHaveBeenCalled()
 expect(m.chatChannelHandleAvailable).not.toHaveBeenCalled()
 expect(client.getQueryData(['chats'])).toEqual([{id:'old'}])
})
test('catalog and chat labels stay separate in both locales',async()=>{
 const {translate}=await vi.importActual<typeof import('@/lib/i18n')>('@/lib/i18n')
 for(const [key,value] of [['New community','Новое сообщество'],['New channel','Новый канал'],['Communities','Сообщества'],['Channels','Каналы'],['Community','Сообщество'],['Channel','Канал']]){
   expect(translate('ru',key)).toBe(value)
   expect(translate('en',key)).toBe(key)
 }
})
