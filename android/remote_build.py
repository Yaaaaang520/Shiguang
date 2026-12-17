"""Build the Android share edition with the original DSH and Codex Remote clients."""
import json
import os
import shutil
import subprocess
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from build import sdk, java, src, root, make_page, vendor, output, version, sign
from editions import copy_notices
from remote_deps import ensure_dependencies, cache, release_files
from remote_flutter import assemble

android = '{http://schemas.android.com/apk/res/android}'
ET.register_namespace('android', android[1:-1])


def manifests(project):
    main = project / 'app/src/main'
    dsh = ET.parse(cache / 'dsh/android/app/src/main/AndroidManifest.xml')
    application = dsh.find('application')
    application.attrib.clear()
    remote = application.find('activity')
    remote.set(android + 'exported', 'false')
    remote.set(android + 'launchMode', 'singleTop')
    for entry in remote.findall('intent-filter'):
        remote.remove(entry)
    dsh.write(project / 'dsh/src/main/AndroidManifest.xml', encoding='utf-8')
    app = ET.parse(src / 'AndroidManifest.xml')
    app_id = app.getroot().attrib.pop('package')
    app_id += '.share'
    element = app.find('application')
    element.set(android + 'label', '拾光分享版')
    element.find('receiver').set(android + 'label', '拾光分享版 · 今日待办')
    for provider in element.findall('provider'):
        suffix = provider.get(android + 'authorities').rsplit('.', 1)[1]
        provider.set(android + 'authorities', app_id + '.' + suffix)
    # Both vendor clients support HTTP on a private LAN. The journal WebView
    # still limits navigation to its own HTTPS origin and forbids mixed content.
    element.set(android + 'usesCleartextTraffic', 'true')
    sessions = ET.SubElement(element, 'activity', dict(remote.attrib))
    sessions.set(android + 'name', 'com.shiji.shiguang.DshSessions')
    client = ET.SubElement(element, 'activity', dict(remote.attrib))
    client.set(android + 'name', 'com.shiji.shiguang.DshClient')
    ET.SubElement(element, 'meta-data', {android+'name':'flutterEmbedding', android+'value':'2'})
    ET.SubElement(element, 'activity', {
        android+'name':'dev.codexremote.codex_remote.MainActivity', android+'exported':'false',
        android+'theme':'@android:style/Theme.Material.Light.NoActionBar',
        android+'hardwareAccelerated':'true', android+'windowSoftInputMode':'adjustResize',
        android+'configChanges':'orientation|keyboardHidden|keyboard|screenSize|smallestScreenSize|locale|layoutDirection|fontScale|screenLayout|density|uiMode'})
    ET.SubElement(app.getroot(), 'uses-feature', {android+'name':'android.hardware.camera', android+'required':'false'})
    app.write(main / 'AndroidManifest.xml', encoding='utf-8')
    return app_id


def compress_skins(public):
    # Preserve dimensions and alpha within the older Android updaters' size limit.
    from PIL import Image
    skins = public / 'skins'
    for image in skins.rglob('*.png'):
        with Image.open(image) as source:
            source.save(image.with_suffix('.webp'), quality=90, method=5)
        image.unlink()
    for file in [public / 'theme.js', public / 'styles.css', *skins.rglob('*.css'), *skins.rglob('*.html')]:
        text = file.read_text('utf8')
        file.write_bytes(text.replace('.png', '.webp').encode('utf8'))


def integrate_sharing(main, public):
    # Apply the hooks to staged sources only. Both editions use the same upstream copies.
    kotlin = main / 'kotlin'
    shutil.copytree(cache / 'codex/APP/android/app/src/main/kotlin', kotlin, dirs_exist_ok=True)
    subprocess.run(['git', 'apply', '--whitespace=nowarn', src / 'remote/codex-android.patch'],
                   cwd=main, check=True)
    activity = kotlin / 'dev/codexremote/codex_remote/MainActivity.kt'
    code = activity.read_text('utf8')
    marker = 'super.configureFlutterEngine(flutterEngine)'
    if code.count(marker) != 1:
        raise ValueError('Codex Flutter notification hook changed')
    code = code.replace(marker, marker + """
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "shiguang/reminders")
            .setMethodCallHandler { call, result ->
                if (call.method == "completed" && call.arguments is String) {
                    com.shiji.shiguang.BriefReminder.codexCompleted(this, call.arguments as String)
                    result.success(null)
                } else result.notImplemented()
            }""")
    start = code.index('                        // ACTION_CREATE_DOCUMENT')
    end = code.index('\n                    }\n                }', start)
    save = code[start:end]
    code = code[:start] + """                        pendingResult = result
                        com.shiji.shiguang.RemoteShare.choose(this, name, cached, bytes, {
                            if (pendingResult === result) {
""" + '\n'.join('        ' + line for line in save.splitlines() if 'pendingResult = result' not in line) + """
                            }
                        }, {
                            if (pendingResult === result) {
                                pendingResult = null
                                result.success(false)
                            }
                        })""" + code[end:]
    activity.write_text(code, 'utf8')
    files = public / 'chat-files.js'
    script = files.read_text('utf8')
    marker = '>下载文件</button>'
    start = script.index('<button type="button" ${id?')
    share = script[start:script.index(marker, start)] + ' data-sg-share="1">分享</button>'
    script = script.replace(marker, marker + share, 1)
    start = script.index('   if(c.native){', script.index('async function trackDownload'))
    script = script[:start] + """   if(control.dataset.sgShare){
    await exportSessionFile(url,name,control,c)
    return
   }
""" + script[start:]
    files.write_text((src / 'remote/dsh-export.js').read_text('utf8') + '\n' + script, 'utf8')


def stage_dsh_reminders(project):
    # Preserve DSH's shared foreground/polling deduplication and tap-to-open target.
    sources = project / 'dsh/src/main/java'
    shutil.copytree(cache / 'dsh/android/app/src/main/java', sources, dirs_exist_ok=True)
    tasks = sources / 'com/dshremote/app/TaskNotifications.java'
    code = tasks.read_text('utf8')
    replacements = {
        'CHANNEL = "dsh_remote_task_results"': 'CHANNEL = "schedule-reminders"',
        'context.getString(R.string.task_result_channel)': '"待办、课程与远程任务"',
        'new Intent(context, MainActivity.class)': 'new Intent().setClassName(context, "com.shiji.shiguang.DshSessions")',
        'android.R.drawable.stat_notify_chat': 'context.getApplicationInfo().icon',
        '.setContentTitle(context.getString(title))': '.setContentTitle("DSH Remote · " + context.getString(title))',
        'if (reason != null && "error".equals(reason.optString("kind")))': '''if (reason != null && reason.optString("kind").matches("(?i).*(cancel|abort|interrupt|stop_requested).*")) {
        type = "agent/error";
        enabled = false;
      }
      if (reason != null && "error".equals(reason.optString("kind")))''',
    }
    for marker, replacement in replacements.items():
        if marker not in code:
            raise ValueError('DSH task notification hook changed: ' + marker)
        code = code.replace(marker, replacement)
    tasks.write_text(code, 'utf8')


def prepare(project):
    main = project / 'app/src/main'
    projects = ['app', 'dsh', 'cap-android', 'cap-app', 'cap-camera', 'cap-local-notifications', 'url_launcher_android']
    for name in projects:
        (project / name / 'src/main').mkdir(exist_ok=True, parents=True)
    shutil.copyfile(src / 'remote.gradle', project / 'build.gradle')
    (project / 'settings.gradle').write_text("rootProject.name='Shiguang'\ninclude " +
        ', '.join(repr(':' + name) for name in projects), encoding='utf8')
    (project / 'gradle.properties').write_text(
        "android.useAndroidX=true\norg.gradle.jvmargs=-Xmx5g -Dfile.encoding=UTF-8\n"
        "android.builder.sdkDownload=false\nandroid.nonFinalResIds=false\nandroid.nonTransitiveRClass=false\n")
    app_id = manifests(project)
    stage_dsh_reminders(project)
    assets = main / 'assets'
    assets.mkdir(exist_ok=True)
    (assets / 'index.html').write_text(make_page(), encoding='utf8')
    shutil.copyfile(root / 'updates/public.der', assets / 'public.der')
    for local in json.loads((vendor / 'manifest.json').read_text('utf8')).values():
        target = assets / 'vendor' / local
        target.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(vendor / local, target)
    shutil.copytree(src / 'res', main / 'res', dirs_exist_ok=True)
    sources = main / 'java'
    sources.mkdir(exist_ok=True)
    for file in src.glob('*.java'):
        text = file.read_text('utf8')
        (sources / file.name).write_bytes(text.encode('utf8'))
    shutil.copyfile(src / 'remote/DshSessions.java', sources / 'DshSessions.java')
    copy_notices(assets)
    for client in ('dsh', 'codex'):
        shutil.copyfile(cache / client / 'LICENSE', assets / (client + '-LICENSE.txt'))
    with ZipFile(release_files / 'dsh-remote.apk') as dsh:
        for name in dsh.namelist():
            if name.startswith(('assets/public/', 'assets/capacitor.')) and not name.endswith('/'):
                dsh.extract(name, main)
    public = assets / 'public'
    integrate_sharing(main, public)
    compress_skins(public)
    shutil.copyfile(root / 'desktop/list-swipe.js', public / 'list-swipe.js')
    shutil.copyfile(root / 'desktop/dsh-sessions.js', public / 'dsh-sessions.js')
    page = public / 'index.html'
    page.write_text(page.read_text('utf8').replace('</body>',
        '<script src="list-swipe.js"></script><script src="dsh-sessions.js"></script></body>'), encoding='utf8')
    # Keep the upstream engine and plugin binaries paired with Flutter 3.47.0.
    compiled = assemble('android-arm64')
    shutil.copytree(compiled / 'flutter_assets', assets / 'flutter_assets', dirs_exist_ok=True)
    native = main / 'jniLibs/arm64-v8a'
    native.mkdir(exist_ok=True, parents=True)
    shutil.copyfile(compiled / 'arm64-v8a/app.so', native / 'libapp.so')
    with ZipFile(release_files / 'codex-remote-client.apk') as flutter:
        for lib in ['libflutter.so', 'libdartjni.so']:
            (native / lib).write_bytes(flutter.read('lib/arm64-v8a/' + lib))
    plugins = [
        'com.it_nomads.fluttersecurestorage.FlutterSecureStoragePlugin',
        'com.github.dart_lang.jni.JniPlugin', 'com.github.dart_lang.jni_flutter.JniFlutterPlugin',
        'dev.steenbakker.mobile_scanner.MobileScannerPlugin',
        'io.flutter.plugins.sharedpreferences.SharedPreferencesPlugin',
        'io.flutter.plugins.urllauncher.UrlLauncherPlugin'
    ]
    registrations = ''.join('        engine.getPlugins().add(new ' + p + '());\n' for p in plugins)
    (sources / 'GeneratedPluginRegistrant.java').write_text(
        'package io.flutter.plugins;\npublic final class GeneratedPluginRegistrant {\n'
        '    public static void registerWith(io.flutter.embedding.engine.FlutterEngine engine) {\n'
        + registrations + '    }\n}\n')
    return app_id


def build_package():
    ensure_dependencies()
    project = cache / 'mobile-oss'
    app_id = prepare(project)
    env = dict(os.environ, JAVA_HOME=str(java.parent), ANDROID_HOME=str(sdk),
               GRADLE_USER_HOME=str(cache / 'cache'))
    env.pop('SHIGUANG_SIGNING', None)
    subprocess.run([str(cache / 'gradle/bin/gradle.bat'), '-p', str(project), '--max-workers=6',
                    f'-PshiguangId={app_id}', '--console=plain', ':app:assembleRelease'], env=env, check=True)
    unsigned = project / 'app/build/outputs/apk/release/app-release-unsigned.apk'
    edition = '分享版'
    sign(unsigned, output / f'拾光-{edition}-{version}-安卓.apk')
