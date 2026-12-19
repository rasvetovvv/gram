// Package androidcompat translates the Android client's API to the existing GRAM API.
package androidcompat

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

type Object = map[string]any

type Config struct {
	Upstream string
	PublicOrigin string
	CookiePath string
}

type Server struct {
	upstream *url.URL
	publicOrigin string
	cookiePath string
	client *http.Client
	mu sync.Mutex
	tokens map[string]socketToken
	challenges map[string]emailChallenge
	connections chan struct{}
}

type result struct { status int; data any; cookies []*http.Cookie }
type socketToken struct { cookies []*http.Cookie; user Object; expires time.Time }
type emailChallenge struct { id string; email string; expires time.Time }
var identifier = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func New(config Config) (*Server,error) {
	u,err:=url.Parse(config.Upstream)
	if err!=nil || u.Host=="" || (u.Scheme!="http" && u.Scheme!="https") || u.User!=nil || u.RawQuery!="" || u.Fragment!="" { return nil,errors.New("invalid upstream URL") }
	public,err:=url.Parse(config.PublicOrigin)
	if err!=nil || public.Scheme!="https" || public.Host=="" || public.User!=nil || public.RawQuery!="" || public.Fragment!="" { return nil,errors.New("invalid public origin") }
	if config.CookiePath=="" { config.CookiePath="/android-api" }
	return &Server{upstream:u,publicOrigin:public.Scheme+"://"+public.Host,cookiePath:config.CookiePath,client:&http.Client{Timeout:20*time.Second,CheckRedirect:func(*http.Request,[]*http.Request)error{return http.ErrUseLastResponse}},tokens:map[string]socketToken{},challenges:map[string]emailChallenge{},connections:make(chan struct{},64)},nil
}

func randomToken() string { var b [32]byte; if _,err:=rand.Read(b[:]);err!=nil { panic(err) };return base64.RawURLEncoding.EncodeToString(b[:]) }
func object(value any) Object { if v,ok:=value.(map[string]any);ok{return v};return Object{} }
func array(value any) []any { if v,ok:=value.([]any);ok{return v};return []any{} }
func text(value any) string { if v,ok:=value.(string);ok{return v};return "" }
func boolean(value any) bool { v,_:=value.(bool);return v }
func number(value any) any { if value==nil{return 0};if v,ok:=value.(json.Number);ok{n,_:=v.Int64();return n};return value }
func (s *Server) wrap(w http.ResponseWriter,status int,data any) {
	w.Header().Set("Content-Type","application/json")
	w.Header().Set("Cache-Control","no-store")
	w.WriteHeader(status)
	if status>=400 { _=json.NewEncoder(w).Encode(Object{"success":false,"data":nil,"error":data});return }
	_=json.NewEncoder(w).Encode(Object{"success":true,"data":data,"error":nil})
}
func (s *Server) fail(w http.ResponseWriter,status int,code,message string) { s.wrap(w,status,Object{"code":code,"message":message}) }
func (s *Server) setCookie(w http.ResponseWriter,name,value string,age int) { http.SetCookie(w,&http.Cookie{Name:name,Value:value,Path:s.cookiePath,MaxAge:age,Secure:true,HttpOnly:true,SameSite:http.SameSiteLaxMode}) }
func upstreamCookies(r *http.Request) []*http.Cookie {
	out:=[]*http.Cookie{}
	for _,c:=range r.Cookies(){name:=c.Name;if name=="auth_refresh_token"{name="gram_refresh"};if name=="gram_access"||name=="gram_refresh"{out=append(out,&http.Cookie{Name:name,Value:c.Value})}}
	return out
}
func mergeCookies(original,updated []*http.Cookie)[]*http.Cookie {values:=map[string]*http.Cookie{};for _,cookie:=range original{values[cookie.Name]=cookie};for _,cookie:=range updated{if cookie.Name=="gram_access"||cookie.Name=="gram_refresh"{values[cookie.Name]=cookie}};out:=[]*http.Cookie{};for _,cookie:=range values{out=append(out,cookie)};return out}
func withRefreshedCookies(r *http.Request, updated []*http.Cookie) *http.Request {
	if len(updated) == 0 {
		return r
	}
	next := r.Clone(r.Context())
	next.Header.Del("Cookie")
	for _, cookie := range mergeCookies(upstreamCookies(r), updated) {
		next.AddCookie(cookie)
	}
	return next
}
func (s *Server) transferCookies(w http.ResponseWriter,cookies []*http.Cookie) {
	for _,c:=range cookies { name:=c.Name;if name=="gram_refresh"{name="auth_refresh_token"};if name!="gram_access"&&name!="auth_refresh_token"{continue};copy:=*c;copy.Name=name;copy.Domain="";copy.Path=s.cookiePath;copy.Secure=true;copy.HttpOnly=true;http.SetCookie(w,&copy) }
}
func (s *Server) upstreamRequest(ctx context.Context,method,path string,body any,cookies []*http.Cookie) (result,error) {
	var reader io.Reader
	if body!=nil { encoded,err:=json.Marshal(body);if err!=nil{return result{},err};reader=bytes.NewReader(encoded) }
	target:=*s.upstream;relative,err:=url.Parse(path);if err!=nil{return result{},err};target.Path=strings.TrimRight(s.upstream.Path,"/")+relative.Path;target.RawQuery=relative.RawQuery
	request,err:=http.NewRequestWithContext(ctx,method,target.String(),reader);if err!=nil{return result{},err}
	request.Header.Set("Origin",s.publicOrigin);request.Header.Set("Content-Type","application/json");request.Header.Set("User-Agent","GRAM-Android-Compatibility/0.1")
	for _,cookie:=range cookies{request.AddCookie(cookie)}
	response,err:=s.client.Do(request);if err!=nil{return result{},err};defer response.Body.Close()
	var data any
	decoder:=json.NewDecoder(io.LimitReader(response.Body,4<<20));decoder.UseNumber()
	if err:=decoder.Decode(&data);err!=nil{return result{},errors.New("upstream returned invalid JSON")}
	return result{response.StatusCode,data,response.Cookies()},nil
}
func (s *Server) call(w http.ResponseWriter,r *http.Request,method,path string,body any) (result,bool) {
	cookies:=upstreamCookies(r)
	res,err:=s.upstreamRequest(r.Context(),method,path,body,cookies);if err!=nil{s.fail(w,502,"UPSTREAM_UNAVAILABLE","Не удалось связаться с GRAM");return result{},false}
	// A 401 from a password-guarded operation means "wrong password", not an expired session:
	// refreshing would rotate the session and repeat the password attempt.
	passwordGuarded:=method=="DELETE"&&path=="/api/users/me"
	if res.status==401 && !passwordGuarded && (path=="/api/auth/me"||!strings.HasPrefix(path,"/api/auth/")) {
		refresh,refreshErr:=s.upstreamRequest(r.Context(),"POST","/api/auth/refresh",nil,cookies)
		if refreshErr==nil&&refresh.status==200 { updated:=mergeCookies(cookies,refresh.cookies);s.transferCookies(w,refresh.cookies);res,err=s.upstreamRequest(r.Context(),method,path,body,updated);if err!=nil{s.fail(w,502,"UPSTREAM_UNAVAILABLE","Не удалось связаться с GRAM");return result{},false};res.cookies=mergeCookies(res.cookies,refresh.cookies) }
	}
	s.transferCookies(w,res.cookies)
	if res.status>=400 { message:=text(object(res.data)["detail"]);if message==""{message=validationMessage(object(res.data)["detail"])};if message==""{message="GRAM отклонил запрос"};code:="REQUEST_FAILED";if res.status==401{code="UNAUTHORIZED"};if res.status==428{code="TWO_FACTOR_REQUIRED"};s.fail(w,res.status,code,message);return result{},false }
	return res,true
}
func readBody(w http.ResponseWriter,r *http.Request)(Object,bool){
	decoder:=json.NewDecoder(http.MaxBytesReader(w,r.Body,64<<10));decoder.UseNumber();var body Object
	if err:=decoder.Decode(&body);err!=nil{return nil,false};var extra any;if decoder.Decode(&extra)!=io.EOF{return nil,false};return body,true
}

func (s *Server) ServeHTTP(w http.ResponseWriter,r *http.Request) {
	path:=r.URL.Path
	log.Printf("android_compat method=%s path=%s",r.Method,path)
	if strings.HasPrefix(path,s.cookiePath+"/"){path=strings.TrimPrefix(path,s.cookiePath)}
	if path=="/health"{s.wrap(w,200,Object{"adapter":"gram-android","status":"ok"});return}
	if path=="/_next/image"{s.optimizedGiftImage(w,r);return}
	if strings.HasPrefix(path,"/gift-art/"){s.staticGiftImage(w,r,path);return}
	if strings.HasPrefix(path, "/media/") || protectedDocumentPath(path) {s.serveMedia(w,r,path);return}
	if r.Method==http.MethodGet||r.Method==http.MethodHead { if target:=s.sharedLink(path); target!="" { http.Redirect(w,r,target,http.StatusFound);return } }
	if path=="/unixproto"{s.serveSocket(w,r);return}
	if path=="/api/auth/csrf"&&r.Method==http.MethodGet{token:=randomToken();s.setCookie(w,"csrf_token",token,3600);s.wrap(w,200,Object{"csrfToken":token});return}
	if r.Method!=http.MethodGet && r.Method!=http.MethodHead {
		cookie,err:=r.Cookie("csrf_token");header:=r.Header.Get("x-csrf-token")
		if err!=nil || header=="" || subtle.ConstantTimeCompare([]byte(cookie.Value),[]byte(header))!=1{s.fail(w,403,"CSRF_INVALID","Обновите сессию и повторите запрос");return}
	}
	if path=="/api/account/upload" && r.Method==http.MethodPost { s.uploadMedia(w,r);return }
	if path=="/api/social/verification" { s.verificationRoute(w,r);return }
	body:=Object{}
	if r.Method!=http.MethodGet&&r.Method!=http.MethodHead&&r.Body!=nil&&r.ContentLength!=0{var ok bool;body,ok=readBody(w,r);if !ok{s.fail(w,400,"INVALID_REQUEST","Некорректный запрос");return}}
	s.route(w,r,path,body)
}

func (s *Server) route(w http.ResponseWriter,r *http.Request,path string,body Object) {
	switch {
	case path=="/api/auth/register"&&r.Method==http.MethodPost:
		res,ok:=s.call(w,r,"POST","/api/auth/register",Object{"email":text(body["email"]),"password":text(body["password"])});if !ok{return}
		if boolean(object(res.data)["requires_email_code"]) {
			token:=randomToken();s.mu.Lock();for key,c:=range s.challenges{if time.Now().After(c.expires){delete(s.challenges,key)}};if len(s.challenges)>=1000{s.mu.Unlock();s.fail(w,503,"BUSY","Повторите регистрацию позже");return};s.challenges[token]=emailChallenge{text(object(res.data)["challenge_id"]),text(body["email"]),time.Now().Add(10*time.Minute)};s.mu.Unlock();s.setCookie(w,"gram_android_challenge",token,600)
			s.wrap(w,200,Object{"account":nil,"verificationRequired":true,"email":body["email"],"emailSent":text(object(res.data)["delivery"])=="sent","emailError":nil});return
		}
		s.wrap(w,200,Object{"account":account(object(object(res.data)["user"]),text(body["email"])),"verificationRequired":false,"email":body["email"],"emailSent":false,"emailError":nil})
	case path=="/api/auth/login"&&r.Method==http.MethodPost:
		res,ok:=s.call(w,r,"POST","/api/auth/login",Object{"identifier":text(body["email"]),"password":text(body["password"]),"two_factor_code":text(body["twoFactorCode"])});if !ok{return}
		if boolean(object(res.data)["requires_email_code"]) {
			token:=randomToken();s.mu.Lock();for key,c:=range s.challenges{if time.Now().After(c.expires){delete(s.challenges,key)}};if len(s.challenges)>=1000{s.mu.Unlock();s.fail(w,503,"BUSY","Повторите вход позже");return};s.challenges[token]=emailChallenge{text(object(res.data)["challenge_id"]),text(body["email"]),time.Now().Add(10*time.Minute)};s.mu.Unlock();s.setCookie(w,"gram_android_challenge",token,600)
			s.wrap(w,403,Object{"code":"EMAIL_NOT_VERIFIED","message":"Введите код, отправленный на вашу почту","details":Object{"email":body["email"],"verificationRequired":true}});return
		}
		s.wrap(w,200,Object{"account":account(object(object(res.data)["user"]),text(body["email"]))})
	case path=="/api/auth/verify-email-code"&&r.Method==http.MethodPost:
		cookie,err:=r.Cookie("gram_android_challenge");if err!=nil{s.fail(w,401,"UNAUTHORIZED","Повторите вход");return};s.mu.Lock();challenge,found:=s.challenges[cookie.Value];s.mu.Unlock();if !found||time.Now().After(challenge.expires)||!strings.EqualFold(text(body["email"]),challenge.email){s.fail(w,401,"UNAUTHORIZED","Повторите вход");return}
		res,ok:=s.call(w,r,"POST","/api/auth/email/verify",Object{"challenge_id":challenge.id,"code":body["code"]});if !ok{return};s.mu.Lock();delete(s.challenges,cookie.Value);s.mu.Unlock();s.setCookie(w,"gram_android_challenge","",-1);s.wrap(w,200,Object{"account":account(object(object(res.data)["user"]),challenge.email)})
	case path=="/api/auth/me"&&r.Method==http.MethodGet:
		res,ok:=s.call(w,r,"GET","/api/auth/me",nil);if !ok{return}
		// Native MeAccount (security screen) reads twoFactorEnabled/twoFactorMethod from this envelope.
		acc:=account(object(res.data),"");identity,err:=s.upstreamRequest(r.Context(),"GET","/api/auth/identity",nil,mergeCookies(upstreamCookies(r),res.cookies))
		if err==nil&&identity.status==200{v:=object(identity.data);acc["email"]=text(v["email"]);enabled:=boolean(v["two_factor_enabled"]);acc["twoFactorEnabled"]=enabled;if enabled{acc["twoFactorMethod"]="TOTP"}}
		s.wrap(w,200,Object{"account":acc})
	case path=="/api/auth/refresh"&&r.Method==http.MethodPost:
		res,ok:=s.call(w,r,"POST","/api/auth/refresh",nil);if ok{s.wrap(w,200,Object{"account":account(object(object(res.data)["user"]),"")})}
	case path=="/api/auth/logout"&&r.Method==http.MethodPost:
		_,ok:=s.call(w,r,"POST","/api/auth/logout",nil);if ok{s.wrap(w,200,Object{"ok":true})}
	case path=="/api/unixproto/token"&&r.Method==http.MethodGet:
		res,ok:=s.call(w,r,"GET","/api/auth/me",nil);if !ok{return};token:=randomToken();s.mu.Lock();for key,t:=range s.tokens{if time.Now().After(t.expires){delete(s.tokens,key)}};if len(s.tokens)>=1000{s.mu.Unlock();s.fail(w,503,"BUSY","Повторите подключение позже");return};s.tokens[token]=socketToken{mergeCookies(upstreamCookies(r),res.cookies),object(res.data),time.Now().Add(time.Minute)};s.mu.Unlock();s.wrap(w,200,Object{"ok":true,"token":token,"expiresAt":time.Now().Add(time.Minute).Format(time.RFC3339)})
	case path=="/api/social/messages"&&r.Method==http.MethodGet:
		res,ok:=s.call(w,r,"GET","/api/chats",nil);if !ok{return};conversations:=[]any{};for _,chat:=range array(res.data){conversations=append(conversations,conversation(object(chat)))};s.withFolders(r,conversations);s.wrap(w,200,Object{"conversations":conversations})
	case path=="/api/social/messages/unread-count"&&r.Method==http.MethodGet:
		res,ok:=s.call(w,r,"GET","/api/chats",nil);if ok{var unread int64;for _,v:=range array(res.data){switch n:=number(object(v)["unread_count"]).(type){case int64:unread+=n;case int:unread+=int64(n)}};s.wrap(w,200,Object{"unreadCount":unread})}
	case path=="/api/social/messages/folders"||strings.HasPrefix(path,"/api/social/messages/folders/"):
		s.folderRoute(w,r,path,body)
	case strings.HasPrefix(path,"/api/social/messages/"):
		s.chatRoute(w,r,strings.TrimPrefix(path,"/api/social/messages/"),body)
	case strings.HasPrefix(path,"/api/unixproto-auth/"):
		s.fail(w,501,"TRANSPORT_UNSUPPORTED","Этот транспорт пока не поддерживается адаптером")
	default:
		if s.socialRoute(w,r,path,body){return}
		s.fail(w,501,"NOT_IMPLEMENTED","Этот раздел ещё не подключён к GRAM")
	}
}

func (s *Server) chatRoute(w http.ResponseWriter,r *http.Request,suffix string,body Object) {
	parts:=strings.Split(suffix,"/");id:=parts[0]
	if !identifier.MatchString(id){s.fail(w,400,"INVALID_REQUEST","Некорректный идентификатор чата");return}
	info,ok:=s.call(w,r,"GET","/api/chats/"+id+"/info",nil);if !ok{return};chat:=object(object(info.data)["chat"])
	r=withRefreshedCookies(r,info.cookies)
	if boolean(chat["is_secret"])||text(chat["kind"])=="secret"{s.fail(w,501,"ENCRYPTION_UNSUPPORTED","Секретные чаты ещё не поддерживаются этой сборкой");return}
	if len(parts)==1 && r.Method==http.MethodGet {
		s.chatHistory(w,r,id,chat,array(object(info.data)["members"]));return
	}
	if len(parts)==1&&r.Method==http.MethodPost{
		for _,key:=range []string{"poll","todo","dice","venue","giveaway"}{if body[key]!=nil{s.fail(w,501,"NOT_IMPLEMENTED","Этот тип сообщения ещё не подключён");return}}
		// CHAT-001: GRAM has no scheduler yet. Sending now would deliver a message the
		// author asked to hold, so a scheduled send is refused before anything is created.
		if body["scheduledAt"]!=nil{s.fail(w,501,"NOT_IMPLEMENTED","Отложенная отправка пока недоступна в GRAM");return}
		if body["media"]!=nil {s.sendChatMedia(w,r,id,body);return}
		payload:=Object{"content":body["content"]};for from,to:=range map[string]string{"clientMessageId":"client_message_id","replyToId":"reply_to_id"}{if body[from]!=nil{payload[to]=body[from]}}
		res,ok:=s.call(w,r,"POST","/api/chats/"+id+"/messages",payload);if ok{s.wrap(w,200,Object{"ok":true,"messageId":object(res.data)["id"],"message":s.message(object(res.data))})};return
	}
	if len(parts)==2&&parts[1]=="read"&&r.Method==http.MethodPost{_,ok:=s.call(w,r,"POST","/api/chats/"+id+"/read",nil);if ok{s.wrap(w,200,Object{"ok":true})};return}
	if len(parts)==2 && r.Method==http.MethodPost && s.chatMessageAction(w,r,id,parts[1],body) { return }
	if len(parts)==2&&parts[1]=="state"&&r.Method==http.MethodPatch{
		payload:=Object{};for from,to:=range map[string]string{"pinned":"pinned","archived":"archived","markedUnread":"marked_unread","muted":"muted"}{if body[from]!=nil{payload[to]=body[from]}}
		// CHAT-006: folderId is a real membership change, not a state flag the API would ignore.
		folderValue,folderSent:=body["folderId"];var folder any
		if folderSent{var ok bool;r,folder,ok=s.assignChatFolder(w,r,id,folderValue);if !ok{return}}
		res,ok:=s.call(w,r,"PATCH","/api/chats/"+id+"/state",payload);if !ok{return}
		conv:=conversation(object(res.data));if folderSent{conv["folderId"]=folder}else{s.withFolders(r,[]any{conv})}
		s.wrap(w,200,Object{"ok":true,"conversation":conv});return
	}
	s.fail(w,501,"NOT_IMPLEMENTED","Это действие ещё не подключено к GRAM")
}
