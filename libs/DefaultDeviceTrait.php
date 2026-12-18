<?php

declare(strict_types=1);

/**
 * Standardgerät: Play (und Inhalte aus Kachel, Favoriten, Skripten) landen dort, wenn gerade kein Gerät aktiv ist.
 * Wert der Property DefaultDevice: '' (keins), 'sonos:<RINCON>' (Sonos-Raum als Ziel, SonosTargetTrait) oder
 * 'name:<Gerätename>' (Spotify-Connect-Gerät, über den Namen, denn die IDs von Web-Playern wechseln).
 */
trait MusicPlayerSpotifyDefaultDeviceTrait
{
    // Während PlayDefault nach einem vergeblichen Versuch auf SendCommand ausweicht: dort nicht noch einmal versuchen
    private bool $defaultTried = false;

    private function RegisterDefaultDevice(): void
    {
        $this->RegisterPropertyString('DefaultDevice', '');
    }

    private function DefaultDeviceSet(): bool
    {
        return preg_match('/^(sonos|name):./', $this->ReadPropertyString('DefaultDevice')) === 1;
    }

    /**
     * Auswahl fürs Formular: Sonos-Räume im Heimnetz und die Spotify-Connect-Geräte, die Spotify gerade kennt.
     * @param list<array{id: string, name: string, type: string}> $Devices aus FormDevices() (ein Abruf für das ganze Formular)
     */
    private function DefaultDeviceFormItem(array $Devices): array
    {
        $current = $this->ReadPropertyString('DefaultDevice');
        $options = [['caption' => $this->Translate('None (device that is active at the moment)'), 'value' => '']];
        try {
            // Einzelne Räume: Gehört der gewählte später zu einer Gruppe, spielt die ganze Gruppe (SonosRoomById)
            foreach ($this->SonosRooms(false) as $room) {
                foreach (($room['members'] ?? []) ?: [['id' => $room['id'], 'name' => $room['name']]] as $member) {
                    $options[] = ['caption' => $member['name'] . ' · Sonos', 'value' => 'sonos:' . $member['id']];
                }
            }
        } catch (\Throwable $e) {
            $this->SendDebug('Sonos', $e->getMessage(), 0);
        }
        foreach ($Devices as $device) {
            $options[] = ['caption' => $device['name'], 'value' => 'name:' . $device['name']];
        }
        $options = array_values(array_intersect_key($options, array_unique(array_column($options, 'value'))));
        if ($current !== '' && !in_array($current, array_column($options, 'value'), true)) {
            $options[] = ['caption' => preg_replace('/^(sonos|name):/', '', $current) . ' (' . $this->Translate('not reachable at the moment') . ')', 'value' => $current];
        }
        return ['type' => 'Select', 'name' => 'DefaultDevice', 'caption' => $this->Translate('Default device'), 'options' => $options];
    }

    /** @return list<array{id: string, name: string, type: string}> Connect-Geräte fürs Formular: angemeldet, ohne Geister */
    private function FormDevices(): array
    {
        if (!$this->SignedIn()) {
            return [];
        }
        $ghosts = $this->GhostPlayers();
        return array_values(array_filter($this->DefaultDeviceList(), static fn (array $d): bool => !in_array($d['id'], $ghosts, true)));
    }

    /** @return list<array{id: string, name: string, type: string}> Spotify-Connect-Geräte, die sich fernsteuern lassen */
    private function DefaultDeviceList(): array
    {
        try {
            $devices = $this->Api('GET', '/v1/me/player/devices')['devices'] ?? [];
        } catch (\Throwable $e) {
            return [];
        }
        $list = [];
        foreach (is_array($devices) ? $devices : [] as $d) {
            if (is_array($d) && is_string($d['id'] ?? null) && is_string($d['name'] ?? null) && $d['name'] !== '' && ($d['is_restricted'] ?? false) !== true) {
                $list[] = ['id' => $d['id'], 'name' => $d['name'], 'type' => is_string($d['type'] ?? null) ? $d['type'] : ''];
            }
        }
        return $list;
    }

    /**
     * Startet $Command (play oder playItem) auf dem Standardgerät. null: keins eingestellt oder nicht erreichbar,
     * dann entscheidet der Aufrufer wie bisher. Für play beschreibt $Args optional, was zuletzt lief
     * (type/id, bei Playlist und Album dazu track, und position).
     * @param array<string, mixed> $Args
     */
    private function PlayOnDefault(string $Command, array $Args): ?bool
    {
        $default = $this->ReadPropertyString('DefaultDevice');
        if ($this->defaultTried || !in_array($Command, ['play', 'playItem'], true) || !preg_match('/^(sonos|name):(.+)$/s', $default, $m)) {
            return null;
        }
        if ($m[1] === 'sonos') {
            $room = $this->SonosRoomById($m[2]);
            if ($room === null) {
                $this->LogMessage(sprintf($this->Translate('Default device "%s" not reachable'), $m[2]), KL_WARNING);
                return null;
            }
            $this->WriteAttributeString('SonosTarget', $room['id']);
            $this->SetBuffer('SonosState', '');
            try {
                if ($Command === 'playItem') {
                    $this->SonosStart($room, (string) $Args['type'], (string) $Args['id'], max(0, (int) ($Args['index'] ?? 0)), is_array($Args['list'] ?? null) ? $Args['list'] : [], 0, '');
                } else {
                    $last = isset($Args['type'], $Args['id']) ? $Args : $this->LastPlayed();
                    if ($last === null) {
                        $this->SonosSoap($room['ip'], 'AVTransport', 'Play', ['InstanceID' => 0, 'Speed' => 1]);
                    } else {
                        $this->SonosStart($room, (string) $last['type'], (string) $last['id'], 0, [], max(0, (int) ($last['position'] ?? 0)), (string) ($last['track'] ?? ''));
                    }
                }
            } catch (\Throwable $e) {
                // Kein stummes Ziel zurücklassen: Befehle gingen sonst an einen Raum, der nicht spielt
                $this->WriteAttributeString('SonosTarget', '');
                throw $e;
            }
            $this->PollSonos();
            return true;
        }
        foreach ($this->DefaultDeviceList() as $device) {
            if (mb_strtolower($device['name']) === mb_strtolower($m[2])) {
                $this->SetBuffer('WantedDevice', $device['id'] . '|' . time());
                $this->RunCommand($Command, $Args, $device['id']);
                $this->SetTimerInterval('PollOnce', 1500);
                return true;
            }
        }
        $this->LogMessage(sprintf($this->Translate('Default device "%s" not reachable'), $m[2]), KL_WARNING);
        return null;
    }

    /** Zuletzt gespielter Titel samt Playlist bzw. Album (für Play auf einem Sonos-Raum, der nichts in der Warteschlange hat). */
    private function LastPlayed(): ?array
    {
        try {
            $item = $this->Api('GET', '/v1/me/player/recently-played', ['limit' => 1])['items'][0] ?? null;
        } catch (\Throwable $e) {
            return null;
        }
        $id = is_array($item) ? (string) ($item['track']['id'] ?? '') : '';
        if (!preg_match('/^[A-Za-z0-9]{22}$/', $id)) {
            return null;
        }
        if (preg_match('/^spotify:(album|playlist):([A-Za-z0-9]{22})$/', (string) ($item['context']['uri'] ?? ''), $c)) {
            return ['type' => $c[1], 'id' => $c[2], 'track' => $id];
        }
        return ['type' => 'track', 'id' => $id];
    }

    /** Aufruf der Kachel, wenn sie kein aktives Gerät sieht (RequestAction „PlayDefault“, JSON). */
    private function HandlePlayDefault(string $Json): void
    {
        $in = json_decode($Json, true);
        $command = is_array($in) ? (string) ($in['c'] ?? '') : '';
        if (!in_array($command, ['play', 'playItem'], true)) {
            throw new InvalidArgumentException('Invalid request');
        }
        $args = [];
        if (isset($in['type']) || $command === 'playItem') {
            $type = (string) ($in['type'] ?? '');
            if (!in_array($type, ['track', 'album', 'playlist', 'artist'], true) || !preg_match('/^[A-Za-z0-9]{22}$/', (string) ($in['id'] ?? ''))
                || (isset($in['track']) && !preg_match('/^[A-Za-z0-9]{22}$/', (string) $in['track']))) {
                throw new InvalidArgumentException('Invalid item');
            }
            $args = ['type' => $type, 'id' => (string) $in['id'], 'index' => max(0, (int) ($in['index'] ?? 0)), 'position' => max(0, (int) ($in['position'] ?? 0))];
            if (isset($in['track'])) {
                $args['track'] = (string) $in['track'];
            }
            if (is_array($in['list'] ?? null)) {
                $args['list'] = array_values(array_filter(array_slice($in['list'], 0, 100), static fn ($u): bool => is_string($u) && preg_match('/^spotify:track:[A-Za-z0-9]{22}$/', $u) === 1));
            }
        }
        try {
            if ($this->PlayOnDefault($command, $args) === null) {
                $this->defaultTried = true;
                try {
                    $this->SendCommand($command, $args);
                } finally {
                    $this->defaultTried = false;
                }
            }
        } catch (\Throwable $e) {
            $this->LogMessage($this->Translate('Spotify command failed') . ' (' . $command . '): ' . $e->getMessage(), KL_WARNING);
        }
    }
}
