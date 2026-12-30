"""The server's part in keeping plans and handing out files. Run: python -m unittest discover tests"""
import json
import os
import sys
import tempfile
import threading
import unittest
import unittest.mock
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server  # noqa: E402
sys.path.insert(0, os.path.join(server.HERE, 'tools'))


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = self.dir.name
        self.was = server.PLANS, server.mission_roots, server.custom_export_folder
        server.PLANS = os.path.join(self.root, 'plans')
        self.recs, self.missions = os.path.join(self.root, 'recs'), os.path.join(self.root, 'missions')
        os.makedirs(self.recs)
        os.makedirs(self.missions)
        server.mission_roots = lambda: [(self.missions, 'mine')]
        self.extra = None
        server.custom_export_folder = lambda: self.extra
        self.srv = server.Server(('127.0.0.1', 0), server.make_handler([self.recs]))
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = 'http://127.0.0.1:%d' % self.srv.server_port

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        server.PLANS, server.mission_roots, server.custom_export_folder = self.was
        self.dir.cleanup()

    def ask(self, path, body=None, **headers):
        if body is not None:
            headers.setdefault('Content-Type', 'application/json')
            body = json.dumps(body).encode('utf-8')
        try:
            with urllib.request.urlopen(urllib.request.Request(self.url + path, data=body, headers=headers)) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def save(self, name, plan, was=''):
        return self.ask('/api/plan?' + urllib.parse.urlencode({'file': name, 'was': was}), plan)[0]

    @staticmethod
    def plan(id_='a', title='A'):
        return {'id': id_, 'title': title, 'map': 'terrain1', 'tokens': []}

    def test_a_plan_is_saved_renamed_and_binned(self):
        self.assertEqual(self.save('A.plan.json', self.plan()), 200)
        self.assertEqual(self.save('B.plan.json', self.plan(title='B'), 'A.plan.json'), 200)
        self.assertEqual(sorted(os.listdir(server.PLANS)), ['B.plan.json'])
        self.assertEqual(self.ask('/api/plan/delete?file=B.plan.json', {})[0], 200)
        self.assertEqual(os.listdir(os.path.join(server.PLANS, 'deleted')), ['B.plan.json'])

    def test_another_plan_is_not_written_over(self):
        self.save('A.plan.json', self.plan('a'))
        self.assertEqual(self.save('A.plan.json', self.plan('b')), 409)

    def test_names_in_any_alphabet_but_no_paths(self):
        self.assertEqual(self.save('Операция Буря.plan.json', self.plan()), 200)
        for bad in ('../x.plan.json', 'a/b.plan.json', 'x.json', 'x.plan.json\n'):
            self.assertEqual(self.save(bad, self.plan()), 400, bad)

    def test_a_write_that_fails_is_answered(self):
        with open(server.PLANS, 'w') as f:   # a file where the folder should be
            f.write('')
        self.assertEqual(self.save('A.plan.json', self.plan()), 500)

    def test_only_the_app_itself_may_save(self):
        self.assertEqual(self.ask('/api/plan?file=A.plan.json', self.plan(), Origin='http://evil.example')[0], 403)
        self.assertEqual(self.ask('/api/plan?file=A.plan.json', self.plan(), **{'Content-Type': 'text/plain'})[0], 415)
        self.assertEqual(self.ask('/api/plans', Host='evil.example')[0], 403)
        self.assertEqual(self.ask('/tools/make_release.py')[0], 404)
        self.assertEqual(self.ask('/.git/config')[0], 404)

    def mission(self, name):
        os.makedirs(os.path.join(self.missions, name))
        with open(os.path.join(self.missions, name, name + '.json'), 'w') as f:
            json.dump({'JsonVersion': 1, 'who': name}, f)

    def test_the_mission_asked_for_is_the_one_opened(self):
        self.mission('Bravo')
        id_ = json.loads(self.ask('/api/missions')[1])['missions'][0]['id']
        self.mission('Alpha')   # one more, listed before it
        self.assertEqual(json.loads(self.ask('/api/mission?id=' + id_)[1])['who'], 'Bravo')

    def test_a_missions_folder_opens_and_no_other(self):
        self.mission('Bravo')
        id_ = json.loads(self.ask('/api/missions')[1])['missions'][0]['id']
        opened, was = [], server.show_folder
        server.show_folder = opened.append
        try:
            self.assertEqual(self.ask('/api/mission/folder?id=' + id_, {})[0], 200)
            self.assertEqual(self.ask('/api/mission/folder?id=nope', {})[0], 404)
            self.assertEqual(self.ask('/api/mission/folder?id=' + id_)[0], 404)   # (not by a plain link)
            self.assertEqual(self.ask('/api/mission/folder?id=' + id_, {}, Origin='http://evil.example')[0], 403)
        finally:
            server.show_folder = was
        self.assertEqual(opened, [os.path.join(self.missions, 'Bravo')])

    def test_a_recordings_link_outlasts_a_new_folder(self):
        with open(os.path.join(self.recs, 'one.acmi'), 'w') as f:
            f.write('x')
        id_ = json.loads(self.ask('/api/recordings')[1])['recordings'][0]['id']
        self.extra = os.path.join(self.root, 'more')
        os.makedirs(self.extra)
        self.assertEqual(self.ask('/api/recording?id=' + urllib.parse.quote(id_)), (200, b'x'))

    def test_one_being_written_is_followed(self):
        import play_live
        path = os.path.join(self.recs, 'now.tmp.acmi')
        item = lambda: json.loads(self.ask('/api/recordings')[1])['recordings'][0]
        since = lambda n: self.ask('/api/recording?id=%s&since=%s' % (urllib.parse.quote(item()['id']), n))
        with play_live.open_as_the_game_does(path) as f:
            f.write(b'one\n')
            f.flush()
            self.assertEqual(since(0), (200, b'one\n'))
            f.write(b'two\n')
            f.flush()
            self.assertEqual(since(4), (200, b'two\n'))
            self.assertEqual(since(8), (200, b''))
            self.assertEqual(since(99), (200, b''))
            self.assertEqual(since('-4'), (200, b'one\ntwo\n'))   # not a number of bytes: the lot
            if os.name == 'nt':   # a long pause: nothing written, but the game still has it
                os_stat = server.time.time
                server.time.time = lambda: os_stat() + 3600
                try:
                    self.assertTrue(item()['live'])
                finally:
                    server.time.time = os_stat
        self.assertTrue(server.being_written(path))   # (just now)
        os.utime(path, (1, 1))
        self.assertFalse(item()['live'])   # left by a crash
        self.assertTrue(item()['unfinished'])
        with open(path, 'rb') as f:
            self.assertEqual(f.read(), b'one\ntwo\n')   # and asking never changed it

    def test_it_says_which_copy_it_is(self):
        self.assertEqual(server.running_on(self.srv.server_port), {'version': server.VERSION, 'folder': server.HERE})


class FoldersTest(unittest.TestCase):
    def folders(self, **value):   # with a registry holding this, or nothing
        reg = unittest.mock.MagicMock()
        reg.QueryValueEx.side_effect = lambda k, name: (value[name], 1) if name in value else (_ for _ in ()).throw(FileNotFoundError())
        with unittest.mock.patch.dict(sys.modules, winreg=reg):
            return server.default_folders()

    def test_tacviews_own_folder_comes_first(self):
        self.assertEqual(self.folders(TacviewExportPath='D:/Flights')[0], 'D:/Flights')

    def test_without_one_the_usual_places_are_looked_in(self):
        for fs in (self.folders(), self.folders(TacviewExportPath='')):
            self.assertTrue(all(fs))
            self.assertIn(os.path.join(os.path.expanduser('~'), 'AppData', 'LocalLow', 'Shockfront', 'NuclearOption', 'Tacview'), fs)


class StampTest(unittest.TestCase):
    def test_the_page_is_stamped(self):   # or a browser can get half of one version and half of another
        sys.path.insert(0, os.path.join(server.HERE, 'tools'))
        import stamp
        with open(os.path.join(server.HERE, 'index.html'), encoding='utf-8', newline='') as f:
            page = f.read()
        self.assertGreater(len(stamp.TAG.findall(page)), 25)
        self.assertTrue(stamp.stamped(page) == page, 'run: python tools/stamp.py')


if __name__ == '__main__':
    unittest.main()
