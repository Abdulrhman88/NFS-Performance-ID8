# NFS Performance 0.1.2 — iDrive 8 ONLY
Experimental read-only monitor for BMW M440i / MHD ENET. Not an official BMW or MHD app.
Source repository for MGU Store (tested offline; real car verification still required).

## Install the source (test only)
1. Keep existing MGU Store and existing renderer sources installed. Required dependencies:
   idrive7-renderd >= 2.1.18 and mgu-inputgate >= 1.1.0 (original idrive7-apps source).
   Do not flash/update the head-unit firmware or remove unrelated tools.
2. Publish the CONTENTS of this folder as your own GitHub repository (branch main).
   mgu-repo.json must be in the repository root, not inside another directory.
   This archive includes the open-source build kit, not BMW's proprietary SDK.
3. With the car parked, connect MGU Store to internet (e.g. phone hotspot).
   Sources > Add source > owner/repo > Branch > main. Check for NFS Performance.
   Install and restart head unit if requested. Stop if Store reports insufficient system
   storage, incompatible HMI or unmet dependencies. Do not force an install.
4. Change Wi-Fi to the MHD ENET network. Confirm the actual adapter IP; the app
   offers 192.168.4.1 or 192.168.100.1 as candidates, not verified for your device.
   Close other apps using OBD / MHD before testing.
5. Park safely, transmission P, parking brake engaged. Open NFS Performance.
   Parameters allows changing each of eight gauges. Press Start / Stop.
   A five-minute test requires a fresh, valid zero speed from the BMW Vehicle2
   signal before any ENET read and stops on nonzero, missing or stale speed,
   loss of visibility or Stop all. No polling after stop.
   To switch a parameter, tap a gauge (when renderer touch is available) or use Parameters.
   For this early version, no CSV logging or MHD tuning/coding is included.

## Parameters
Eight default slots: relative manifold pressure, Lambda B1S1, intake air temperature,
fuel rail pressure, coolant, oil temperature, RPM, throttle. Also configurable:
absolute manifold pressure, ambient pressure, vehicle speed, ECU voltage.
The adapter first checks standard OBD Mode 01 support; if unavailable, it tries the existing read-only UDS identifiers. Permanently rejected channels are skipped for the rest of the test. Transport failures pause ENET while fresh BMW measurements continue. Native values update independently of the diagnostic requests.
BMW read-only signals supply vehicle speed, and optionally RPM, coolant and oil
when ENET values are unavailable. Status reports the two sources separately and
shows the actual ENET refusal or transport error. Vehicle compatibility is unverified.
Relative manifold pressure is MAP minus barometric pressure, not a proprietary MHD
boost channel, and the standard MAP PID has a limited range. Unsupported values
are not fabricated. MHD-specific RAM, PI+, per-cylinder timing corrections, etc.
are not implemented in this version.
Actual car connectivity and local network access remain unverified. The source
declares mguInternet using the Store's documented package flag; no firewall,
routing, permissions or firmware changes are performed by the app.

## Local testing
    node tests/enet.test.js
    python3 kit/tools/build.py --preview-only nfs_performance
    node tests/mock_preview.js preview-mock
The visual test uses synthetic values and cannot read a vehicle. The ENET test
uses a loopback TCP server. A package generation test with a local dummy SDK
verified ID8-only RHMI declarations and presence of the network flag. Neither
the dummy SDK nor the test archives are shipped. On the head unit, MGU Store's
normal source build uses its own SDK. Do not install test artifacts or distribute
any proprietary SDK.
Upstream kit: cauliflowermossgrape/idrive7-apps, commit
0a5f8bb27199cd17b13198de098e7e539512096f, MIT license (see LICENSE).
Modified kit/tools/build.py: preserve mguInternet and filter package HMI to ID8.
MGU Store publishing reference:
https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md
