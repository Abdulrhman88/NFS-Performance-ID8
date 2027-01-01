# iDrive 8 dashboards

Use one MGU Store source, Abdulrhman88/NFS-Performance-ID8 on main. Refresh the source and install or update each dashboard separately. No need to remove either app. Both app IDs and existing settings keys are unchanged. The top-performance branch points to the same combined release for existing installations.

- NFS Performance 0.1.15 — configurable gauges, BMW internal or ENET, and separate QR counters.
- Top performance 0.1.3 — Top performance by the only option. Three-second TOP startup screen (tap a tab to skip), Street, Track, Thermals, Fuel & ignition, Chassis and optional Fuel mix. Adapted from the MIT M Vitals app with owner-supplied artwork.

## Changes and limitations

Only the focused, visible MAIN screen should issue active diagnostic reads. Sleep, ignition shutdown, Stop all and loss of foreground pause them. Passive BMW notifications may stay subscribed. A request already dispatched may still finish. Normal operation relies on the head unit reporting visibility, power and vehicle events. Avoid concurrent diagnostic clients, especially during programming. When the vehicle condition service is missing, NFS requires a recent speed reading and TOP requires a recent running-engine RPM for diagnostic polling. The apps do not implement an interprocess lock.

Smooth pointers and bars use raw samples for digital values, peaks and warnings. Sensor rates still depend on the car. Unchanged software frames are skipped, the previous pixel buffer is reused, and the local log is rate limited. GPU and RAM paths retain their cadence. If RAM frames fail, regular fallback PNG writes are limited to four per second per graphic and RAM is retried after a minute. A degraded renderer can look slower. Some resource and settings writes are still necessary.

Simulated tests only. Verify while parked on the target car. Check version numbers, keep demo off for real readings, confirm the camera retains priority and readings resume when returning to each app. Do not rely on this experimental display for tuning or safety. Vehicle sleep and actual resource use require hardware verification.

    python3 kit/tools/build.py --preview-only nfs_performance
    python3 kit/tools/build.py --preview-only top_performance
    node tests/foreground.js
    node tests/storage.js
    node tests/motion.js

Build both previews from source before testing. MGU Store builds from apps and kit using the target SDK.

## NFS Performance notes — iDrive 8 ONLY
Experimental read-only monitor for BMW M440i / MHD ENET. Not an official BMW or MHD app.
Source repository for MGU Store (tested offline; real car verification still required).

## 0.1.14 test on iDrive 8
While parked, choose BMW internal (test) and BMW internal boost → Auto (Sport first). The dial names its active source. Auto starts with DME and prefers the BMW Sport display (FES) after receiving the vehicle pressure unit and a changing, valid pressure. FES samples expire after 900 ms. Auto restores DME requests on expiry. Sport display only never requests DME boost. DME only retains the diagnostic pressure path. ENET still uses MAP.

The ring and needle use the kit's smooth function. Numbers and peaks use measured samples. Settings → QR log reports received sample counts, mean gaps and maximum gaps in milliseconds, including intervals across pauses. Compare FES, DME and rpm during a single continuous run. Clear QR log resets the report, so only use it before a run. Run tests/sport.js with a fresh scratch directory and auto, fes or dme as arguments after building the preview. Real vehicle compatibility and agreement with MHD are unverified.

## Internal diagnostics
The default internal layout tries one read-only UDS request for two pressure inputs and four other measurements when RPM, oil and coolant come from BMW signals. It accepts only complete, ordered responses. If the group is unavailable, the app tries the four standard channels together and reads pressure separately. If both groups fail, slow individual requests prioritize the oldest eligible channel. The QR report labels the smaller group secondary. After a good sample, one missed individual pressure read retries after 150 ms. Existing stale indicators remain active.

In rendered Settings, QR log now shows internal diagnostic counters for this process. Clear QR log resets just these counters. App log retains the full rotating local history. The short report counts successes, failures and maximum elapsed milliseconds by request type. It does not contain sensor values or VIN. Run node tests/group.js and node tests/session.js after building the preview.

While parked, open Parameters > Telemetry source > BMW internal (test). This mode uses BMW signals and read-only internal diagnostics without adapter Wi-Fi. ENET (MAP) remains the default and uses the adapter as before. Close other diagnostic apps first. The header shows BMW and DME channel counts. Confirm fresh RPM and temperatures first, then check Turbo PSI (DME). On return from the camera, wait for a fresh speed signal. Never operate the display while driving.

DME Turbo PSI uses measured PID 70 sensor A pressure relative to ambient PID 33, with a zero floor. This release adds read-only BMW alternatives 4205 and 4201 when a pressure read fails. Lambda, intake air, fuel rail and throttle can try the corresponding F4xx identifiers after repeated misses or a rejection. Support varies by ECU. Internal monitoring limits pending replies and logs per-channel failures and recoveries. NO BARO, NO PSI and BUSY indicate missing inputs or a busy link. STALE marks an older sample. Unsupported data stays unavailable. This is not an MHD stream. All internal gauge samples can wake the display between scheduled frames. Timing and channel support depend on the car. The internal link serializes requests with a minimum 25 ms gap after replies. Test in simulation with node tests/internal.js, node tests/pressure.js, node tests/internal_ui.js tmp-ui and node tests/cadence.js tmp-cadence after the preview build.

## ENET mode
0.1.9 automatically resumes visible monitoring, reuses the ENET connection and delivers Boost (MAP) as soon as both pressures arrive. One read at a time, at least 40 ms between request starts on each connection. When Boost is first, long sweeps also revisit MAP using the same sweep's barometric reading (up to one second old).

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
4. For ENET only, change Wi-Fi to the MHD ENET network. Confirm the actual adapter IP; the app
   offers 192.168.4.1 or 192.168.100.1 as candidates, not verified for your device.
   Close other apps using OBD / MHD before testing.
5. Park safely, transmission P, parking brake engaged. Open NFS Performance.
   Parameters allows changing each of eight gauges.
   Monitoring starts on MAIN after a fresh valid vehicle speed sample.
   Start / Stop toggles the session. Valid nonzero speed keeps read-only monitoring
   active when the platform permits. Missing or invalid speed pauses diagnostics
   until fresh speed returns. Leaving MAIN closes the connection. Returning from a camera or another view
   starts a new connection automatically, retaining peaks within the app process.
   Manual Stop and Stop All prevent automatic restart until explicitly started.
   The camera and platform restrictions always have priority.
   Configure while parked only. Use a passenger to check operation on the road.
   A zero speed sample does not verify the transmission position.
   No firmware changes or platform lock overrides. No CSV or tuning.

## Parameters
Eight default slots: relative manifold pressure, Lambda B1S1, intake air temperature,
fuel rail pressure, coolant, oil temperature, RPM, throttle. Also configurable:
absolute manifold pressure, ambient pressure, vehicle speed, ECU voltage.
The adapter first checks standard OBD Mode 01 support; if unavailable, it tries the existing read-only UDS identifiers. Permanently rejected channels are skipped for the rest of the test. Read timeouts now cool down the affected PID independently (1.2–6 seconds), so other channels continue. Connection failures retry with bounded backoff (0.5–6 seconds) during a visible session. Last readings (including when speed drops out) may be retained for up to 30 seconds with an explicit amber STALE age, never as live or as new peak samples. Native values update independently of the diagnostic requests. The software renderer targets 8 frames per second; actual ECU and HMI latency are not guaranteed. The new original NFS dials retain selectable parameters and session peaks (minimum lower left, maximum lower right).
BMW read-only signals supply vehicle speed, and optionally RPM, coolant and oil
in preference to ENET. Status reports the two sources separately and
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
    node tests/dropouts.js
    node tests/pending.js tmp-pending
    node tests/mock_preview.js preview-mock
    ALL_OK=1 node tests/mock_preview.js preview-all

The visual test uses synthetic values and cannot read a vehicle. The ENET test
uses a loopback TCP server. An earlier package generation test with a local dummy SDK
verified ID8-only RHMI declarations and presence of the network flag. Neither
the dummy SDK nor the test archives are shipped. On the head unit, MGU Store's
normal source build uses its own SDK. Do not install test artifacts or distribute
any proprietary SDK.
Upstream kit: cauliflowermossgrape/idrive7-apps, commit
0a5f8bb27199cd17b13198de098e7e539512096f, MIT license (see LICENSE).
Modified kit/tools/build.py: preserve mguInternet and filter package HMI to ID8.
MGU Store publishing reference:
https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md
