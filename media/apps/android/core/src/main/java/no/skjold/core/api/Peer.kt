package no.skjold.core.api

import kotlinx.serialization.Serializable

@Serializable data class Peer(val id:String, val name:String, val itemId:String, val title:String, val paused:Boolean, val position:Double)
@Serializable data class RemoteCommand(val itemId:String, val action:String, val position:Double)
@Serializable data class PeerReply(val devices:List<Peer>, val command:RemoteCommand? = null)
