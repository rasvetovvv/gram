package main

import (
	"log"
	"net/http"
	"os"
	"time"

	"gram/gateway/internal/androidcompat"
)
func main(){
	upstream:=os.Getenv("GRAM_ANDROID_UPSTREAM");if upstream==""{upstream="http://api:8000"}
	origin:=os.Getenv("GRAM_ANDROID_PUBLIC_ORIGIN");if origin==""{origin="https://imlarp.xyz"}
	adapter,err:=androidcompat.New(androidcompat.Config{Upstream:upstream,PublicOrigin:origin,CookiePath:"/android-api"});if err!=nil{log.Fatal(err)}
	address:=os.Getenv("GRAM_ANDROID_ADDR");if address==""{address=":4080"}
	server:=&http.Server{Addr:address,Handler:adapter,ReadHeaderTimeout:5*time.Second,IdleTimeout:90*time.Second,MaxHeaderBytes:16<<10}
	log.Printf("GRAM Android compatibility adapter listening on %s",address)
	log.Fatal(server.ListenAndServe())
}
