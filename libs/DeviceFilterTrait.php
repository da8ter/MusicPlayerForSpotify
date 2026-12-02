<?php

declare(strict_types=1);

/**
 * Welche Geräte die Geräteauswahl der Kachel zeigt (nur die Anzeige; Standardgerät, Skripte und TransferPlayback
 * bleiben unberührt). Spotify liefert je Gerät Name und Typ (Speaker, Computer …), aber keinen Hersteller: Ein Echo
 * ist nur am Namen zu erkennen. Sonos-Räume kommen aus dem Heimnetz und sind deshalb als Art eindeutig.
 * Schlüssel wie beim Standardgerät: 'name:<Gerätename>' bzw. 'sonos:<RINCON>' (einzelner Raum).
 */
trait MusicPlayerSpotifyDeviceFilterTrait
{
    private function RegisterDeviceFilter(): void
    {
        $this->RegisterPropertyBoolean('ShowConnect', true);
        $this->RegisterPropertyBoolean('ShowSonos', true);
        $this->RegisterPropertyString('HideNames', '');
        $this->RegisterPropertyString('HiddenDevices', '[]');
    }

    /**
     * Formularblock: Schalter je Art, Namensmuster und eine Liste der bekannten Geräte mit Häkchen.
     * @param list<array{id: string, name: string, type: string}> $Devices aus FormDevices()
     */
    private function DeviceFilterFormItems(array $Devices): array
    {
        $rows = [];
        foreach ($this->DeviceFilterRows() as $row) {
            $rows[$row['Key']] = $row;
        }
        $seen = [];
        try {
            foreach ($this->SonosRooms(false) as $room) {
                foreach (($room['members'] ?? []) ?: [['id' => $room['id'], 'name' => $room['name']]] as $member) {
                    $seen['sonos:' . $member['id']] = [$member['name'], 'Sonos'];
                }
            }
        } catch (\Throwable $e) {
            $this->SendDebug('Sonos', $e->getMessage(), 0);
        }
        foreach ($Devices as $device) {
            $seen['name:' . $device['name']] = [$device['name'], 'Spotify Connect' . ($device['type'] !== '' ? ' · ' . $device['type'] : '')];
        }
        foreach ($seen as $key => [$name, $kind]) {
            $rows[$key] = ['Key' => $key, 'Name' => $name, 'Kind' => $kind, 'Show' => $rows[$key]['Show'] ?? true];
        }
        return [
            ['type' => 'Label', 'caption' => $this->Translate('Device selection of the tile: which devices it offers. The active device always stays visible; scripts and the default device are not affected.')],
            ['type' => 'CheckBox', 'name' => 'ShowConnect', 'caption' => $this->Translate('Show Spotify Connect devices')],
            ['type' => 'CheckBox', 'name' => 'ShowSonos', 'caption' => $this->Translate('Show Sonos rooms')],
            ['type' => 'ValidationTextBox', 'name' => 'HideNames', 'caption' => $this->Translate('Hide devices whose name contains (comma separated, e.g. Echo)')],
            // Symcon speichert nur bearbeitbare Spalten; ohne save fehlte der Schlüssel. Die gespeicherten Zeilen sind oben
            // schon in values gemischt, daher nicht noch einmal zeilenweise (nach Position) aus der Eigenschaft laden.
            ['type' => 'List', 'name' => 'HiddenDevices', 'caption' => $this->Translate('Known devices'), 'add' => false, 'delete' => true, 'rowCount' => min(12, max(3, count($rows))),
                'loadValuesFromConfiguration' => false,
                'columns' => [
                    ['caption' => 'Key', 'name' => 'Key', 'width' => '0px', 'visible' => false, 'save' => true],
                    ['caption' => $this->Translate('Device'), 'name' => 'Name', 'width' => 'auto', 'save' => true],
                    ['caption' => $this->Translate('Kind'), 'name' => 'Kind', 'width' => '220px', 'save' => true],
                    ['caption' => $this->Translate('Show'), 'name' => 'Show', 'width' => '90px', 'edit' => ['type' => 'CheckBox']],
                ],
                'values' => array_values($rows)],
        ];
    }

    /** @return list<array{Key: string, Name: string, Kind: string, Show: bool}> gespeicherte Zeilen (nur gültige) */
    private function DeviceFilterRows(): array
    {
        $rows = json_decode($this->ReadPropertyString('HiddenDevices'), true);
        $out = [];
        foreach (is_array($rows) ? $rows : [] as $row) {
            if (is_array($row) && is_string($row['Key'] ?? null) && preg_match('/^(sonos|name):./', $row['Key'])) {
                $out[] = ['Key' => $row['Key'], 'Name' => (string) ($row['Name'] ?? ''), 'Kind' => (string) ($row['Kind'] ?? ''), 'Show' => ($row['Show'] ?? true) !== false];
            }
        }
        return $out;
    }

    /** Für die Kachel: Arten, Namensmuster (klein geschrieben) und ausgeblendete Schlüssel. */
    private function DeviceFilterTile(): array
    {
        $hide = array_values(array_unique(array_filter(array_map(static fn (string $p): string => mb_strtolower(trim($p)), explode(',', $this->ReadPropertyString('HideNames'))), static fn (string $p): bool => $p !== '')));
        $hidden = array_values(array_map(static fn (array $r): string => $r['Key'], array_filter($this->DeviceFilterRows(), static fn (array $r): bool => !$r['Show'])));
        return [
            'connect' => $this->ReadPropertyBoolean('ShowConnect'),
            'sonos'   => $this->ReadPropertyBoolean('ShowSonos'),
            'hide'    => array_slice($hide, 0, 50),
            'hidden'  => array_slice($hidden, 0, 200),
        ];
    }
}
