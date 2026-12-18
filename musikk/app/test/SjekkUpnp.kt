package expo.modules.klanglan
fun main() {
 val avsender = "spiller.eksempel.no"
 val url = "http://${avsender}:8000/desc.xml"
 fun les(u:String) = beskrivelse("HTTP/1.1 200 OK\r\nLocAtIon: $u\r\n\r\n",avsender)
 check(les(url) == url)
 check(les("https://eksempel.no/") == null)
 check(les("http://eksempel.no/") == null)
 check(les("ingen adresse") == null)
 check(les(url.replace("8000","70000")) == null)
 println("Fem kontroller bestått")
}
