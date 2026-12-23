extends "res://verification/SmokeClient.gd"

func _run():
	var spoof_ticket: String = OS.get_environment("MANA_SPOOF_TICKET")
	if not spoof_ticket.is_empty():
		if not await _wait_until(func(): return Network.clientConnected and Launcher.GUI and Launcher.GUI.isInitialized, "connected without native login"):
			return
		Network.CreateAccount("UnauthorizedNewAccount", "LocalOnlyPassword", "test@example.invalid", false)
		await create_timer(1.5).timeout
		if FSM.currentState == FSM.States.CHAR_SCREEN:
			printerr("MANA_SMOKE_FAIL: native registration bypassed integrated mode")
			quit(1)
			return
		# A forged RPC peer argument must not replace the actual transport sender.
		Network.Client.multiplayerAPI.rpc(NetworkCommons.PeerAuthorityID, Network, "LoginWithNimrod", [spoof_ticket, -123456])
	if not await _wait_until(func(): return not NimrodBridge.client_identity.is_empty() and Launcher.Player != null and FSM.IsGameState(), "Nimrod character entered authoritative map", 40.0):
		return
	if Network.Client.isOffline or Network.ENetServer or Network.WebSocketServer:
		quit(1)
		return
	var player: Entity = Launcher.Player
	if player.nick != "Nimrod Test Hero":
		printerr("MANA_SMOKE_FAIL: linked character name was not preserved: " + player.nick)
		quit(1)
		return
	await create_timer(1.0).timeout
	Network.TriggerCloseContext()
	await create_timer(0.5).timeout
	Launcher.Action.set_physics_process(false)
	var before: Vector2 = player.position
	var frame_before: int = player.lastUpdateFrameID
	var distance: float = 0.0
	for direction in [Vector2.DOWN, Vector2.RIGHT, Vector2.UP, Vector2.LEFT]:
		Network.SetMovePos(direction)
		await create_timer(1.5).timeout
		Network.SetMovePos(Vector2.ZERO)
		await create_timer(0.3).timeout
		distance = before.distance_to(player.position)
		if distance >= 2.0:
			break
	if distance < 2.0 or player.lastUpdateFrameID <= frame_before:
		printerr("MANA_SMOKE_FAIL: no server-confirmed movement")
		quit(1)
		return
	var game_id: int = int(NimrodBridge.client_identity.get("game_character_id", 0))
	if game_id <= 0:
		printerr("MANA_SMOKE_FAIL: missing persisted game character")
		quit(1)
		return
	print("NIMROD_MANA_PASS: linked character=%s game_id=%d movement=%.2fpx" % [player.nick, game_id, distance])
	Network.DisconnectAccount()
	await create_timer(0.5).timeout
	quit(0)
