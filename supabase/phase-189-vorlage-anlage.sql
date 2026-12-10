-- Dokumentvorlagen: neue Art "Anlage zum Arbeitsvertrag" und die beiden Texte von Spanier & Bichler (Abmahnung, Alkohol- und Drogenverbot)
-- Mehrfach ausfuehrbar. Bestehende, schon befuellte Vorlagen werden NICHT ueberschrieben.
-- NUR im Supabase-Projekt scaffold-os-spanier-bichler (wyslnsfmoquxvjkkjeds) ausfuehren.

do $$
declare r record;
begin
  for r in
    select conrelid::regclass as t, conname
    from pg_constraint
    where contype = 'c'
      and conrelid in ('public.dokument_vorlagen'::regclass, 'public.employee_erstellte_dokumente'::regclass)
      and pg_get_constraintdef(oid) like '%abmahnung%'
  loop
    execute format('alter table %s drop constraint %I', r.t, r.conname);
  end loop;
end $$;

alter table public.dokument_vorlagen add constraint dokument_vorlagen_art_check
  check (art in ('arbeitsvertrag_befristet', 'arbeitsvertrag_unbefristet', 'unterweisung', 'kuendigung', 'arbeitgeberdarlehen', 'abmahnung', 'anlage_arbeitsvertrag'));
alter table public.employee_erstellte_dokumente add constraint employee_erstellte_dokumente_art_check
  check (art in ('arbeitsvertrag_befristet', 'arbeitsvertrag_unbefristet', 'unterweisung', 'kuendigung', 'arbeitgeberdarlehen', 'abmahnung', 'anlage_arbeitsvertrag'));

insert into public.dokument_vorlagen (art, inhalt) values
('abmahnung', $vorlage${{name}}
{{strasse}}
{{plz}} {{ort}}

{{heute}}

Betreff: Abmahnung

Sehr geehrte/r {{name}},

wegen des nachfolgend näher dargestellten Verhaltens Ihrerseits und dem daraus resultierenden massiven Verstoßes gegen Ihre arbeitsvertraglichen Verpflichtungen uns gegenüber sprechen wir Ihnen hiermit

eine Abmahnung

aus.

Gegenstand der von uns hier ausgesprochenen Verwarnung ist der Ihnen hinreichend bekannte Sachverhalt wie folgt:

Entsprechend des mit Ihnen geschlossenen Arbeitsvertrages haben Sie die Pflicht, nach Maßgabe von Betriebsanweisungen und unter Berücksichtigung der betriebsüblichen Arbeitszeiten und der Personaleinsatzpläne Ihre Arbeit pünktlich anzutreten.

Am __________ und am __________ sind Sie ohne Rücksprache mit der Geschäftsleitung zu halten, d. h. ohne Genehmigung, von der Arbeit ferngeblieben. Sie haben sich auch in keinster Weise bei der Geschäftsleitung abgemeldet.

In der vergangenen Zeit kam es bereits mehrfach vor, dass Sie Ihre Arbeit nicht pünktlich angetreten haben.

Ein derartiges vertragswidriges Verhalten wird von uns indes nicht hingenommen und kann auch nicht ohne Konsequenzen bleiben. Wir sind zur Aufrechterhaltung und zur reibungslosen Führung unseres Betriebs unbedingt auf zuverlässige und verantwortungsbewusste Mitarbeiter angewiesen, die sich der Tragweite ihres Handelns bewusst sind. Unentschuldigtes Fernbleiben von der Arbeit führt zu einer nachhaltigen Schädigung unseres Unternehmens und kann im schlimmsten Fall sogar zu Auftragsverlusten oder Schadensersatzverpflichtungen gegenüber unseren Kunden führen.

Des Weiteren führte Ihr Verhalten zu großem Unmut bei Ihren Kollegen.

Aufgrund Ihres Verhaltens war bzw. ist es notwendig, die vorstehende Abmahnung auszusprechen und Sie auf diesem Wege anzuhalten, mit sofortiger Wirkung Ihren arbeitsvertraglichen Verpflichtungen uneingeschränkt ordnungsgemäß nachzukommen.

Sollten Sie gegen klare Arbeitsanweisungen und/oder arbeitsvertragliche Verpflichtungen auch nur ein einziges Mal verstoßen, sehen wir uns gezwungen, Ihnen eine fristlose Kündigung auszusprechen.

Mit freundlichen Grüßen

Jeanette Spanier-Stark & Sebastian Bichler$vorlage$),
('anlage_arbeitsvertrag', $vorlage${{name}}
{{strasse}}
{{plz}} {{ort}}

{{heute}}

Betreff: Anlage 1 zum Arbeitsvertrag: Alkohol- und Drogenverbot

Sehr geehrte Mitarbeiter,

Errichtung eines generellen Alkohol- und Drogenverbots

§ 1 Regelungsgegenstand

Gegenstand dieser Betriebsvereinbarung ist die Errichtung eines generellen Alkohol- und Drogenverbots auf dem Betriebsgelände und Baustellen der Firma. Zur Gewährleistung der Sicherheit der Mitarbeiter/innen und der betrieblichen Anlagen ist es erforderlich, eine verbindliche Regelung für alle Mitarbeiter/-innen zu schaffen.

§ 2 Alkohol- und Drogenverbot

1. Um die mit dem Alkohol- und Drogengenuss verbundenen Gefahren für die Sicherheit der Mitarbeiter/-innen und der betrieblichen Anlagen zu vermeiden, ist es verboten,
• im alkoholisierten Zustand oder unter Drogeneinfluss in die Firma zu kommen,
• alkoholische Getränke, zum Beispiel Bier oder Spirituosen, oder Drogen in die Firma mitzubringen, um diese während der Fahrt oder während der Arbeitszeit zu sich zu nehmen,
• Alkohol in der Firma zu trinken oder zu verteilen oder Drogen zu sich zu nehmen während der Arbeitszeit.
2. Das Alkohol- und Drogenverbot besteht von Arbeitsbeginn bis Arbeitsende, einschließlich der Pausen innerhalb und außerhalb des Betriebsgeländes.
3. Mitarbeiter/-innen, die Alkohol oder Drogen zu sich genommen haben, dürfen nicht beschäftigt werden. Für die Zeiten des alkoholbedingten Arbeitsausfalls wird kein Arbeitsentgelt gezahlt.

§ 3 Aufgaben des Arbeitgebers, der Vorgesetzten

1. Der Arbeitgeber sowie alle Mitarbeiter/-innen in Vorgesetztenfunktion sind angewiesen, jeglichen Alkoholgenuss oder Drogenkonsum in der Firma zu unterbinden. Wird ein Mitarbeiter/eine Mitarbeiterin im alkoholisierten Zustand oder unter Drogeneinfluss am Arbeitsplatz oder auf dem Betriebsgelände angetroffen, so ist er/sie von seinem/ihrer Vorgesetzten vom Arbeitsplatz zu entfernen.
2. Die Vorgesetzten haben darauf hinzuwirken, dass auch keine alkoholischen Getränke sowie Drogen am Arbeitsplatz, in den Aufenthaltsräumen oder in Schränken verwahrt werden. Hierzu sind in begründeten Verdachtsfällen Stichproben zulässig.
3. Alle Vorgesetzten haben in den Fällen, in denen ein begründeter Verdacht des Alkohol- oder Drogenkonsums besteht, die Pflicht, den/die unmittelbaren Vorgesetzten des betroffenen Mitarbeiters/der betroffenen Mitarbeiterin zu informieren.

§ 4 Verdachtsfälle und Beschäftigungsverbot

1. Mitarbeiter/-innen, die Alkohol oder Drogen zu sich genommen haben oder bei denen ein begründeter Verdacht des Alkoholkonsums besteht, dürfen nicht beschäftigt werden. Sie sind von ihrem/ihrer Vorgesetzten vom Arbeitsplatz zu entfernen.
2. Ein begründeter Verdacht auf Alkoholkonsum besteht vor allem bei
• starkem Alkoholgeruch (Alkoholfahne),
• unsicherem Gang,
• lallender Sprache,
• oder anderen Verhaltensweisen, die einen Rückschluss auf Alkohol- oder Drogenkonsum zulassen oder dazu führen, dass der/die Mitarbeiter/-in zurzeit nicht uneingeschränkt einsetzbar ist.
3. Sofern der/die Mitarbeiter/-in seine/ihre Arbeit nicht wieder kurzfristig aufnehmen kann, wird er/sie auf seine/ihre Kosten nach Hause befördert.
4. Der/die unmittelbare Vorgesetzte des betroffenen Mitarbeiters/der betroffenen Mitarbeiterin hat dafür Sorge zu tragen, dass sich der/die angetrunkene Mitarbeiter/-in nicht ohne Begleitung auf dem Firmengelände bewegt.

§ 5 Durchführung von Alkohol- oder Drogenkontrollen

1. Bei begründetem Verdacht einer Einschränkung der Arbeitsfähigkeit hat der/die betroffene Mitarbeiter/-in die Pflicht, seinerseits/ihrerseits die Umstände seiner/ihrer Arbeitsfähigkeit bzw. Arbeitsunfähigkeit klären zu helfen.
2. Mitarbeiter/-innen unter Verdacht des Alkohol- oder Drogeneinflusses können sich deshalb einem Alkohol- oder Drogentest unterziehen (Atem-Alkohol-Messgerät oder amtliche Blutentnahme mit Untersuchung auf Blutalkohol oder Drogen).
3. Der/die Mitarbeiter/-in kann verlangen, dass er/sie das Atem-Alkohol-Messgerät nur in Gegenwart eines Beamten/einer Beamtin des Gewerbeaufsichtsamts oder des Amtes für Arbeitsschutz betätigt.
4. Erklärt sich der/die Mitarbeiter/-in zu einem Bluttest bereit, so kann er/sie einen Arzt der eigenen Wahl benennen. Benennt der/die Mitarbeiter/-in keinen eigenen Arzt, der bereit ist, den Bluttest innerhalb von 30 Minuten durchzuführen, ist die Firma berechtigt, einen Arzt/eine Ärztin nach seiner/ihrer Wahl zu bestimmen.

§ 6 Arbeitsrechtliche Konsequenzen

1. Für die Zeit eines Alkohol- oder drogenbedingten Arbeitsausfalls wird kein Arbeitsentgelt gezahlt.
2. Bei einem Verstoß gegen diese Betriebsvereinbarung erhält der/die Mitarbeiter/-in eine Abmahnung.
3. In schweren Fällen oder in Wiederholungsfällen kann dem/der Mitarbeiter/-in ordentlich fristgemäß oder außerordentlich fristlos gekündigt werden.
4. Darüber hinausgehende Schadenersatzansprüche des Arbeitgebers für Schäden, die von dem/der Mitarbeiter/-in im alkoholisierten Zustand verursacht wurden, können daneben geltend gemacht werden.

§ 7 In-Kraft-Treten und Kündigung

1. Diese Betriebsvereinbarung tritt mit der Unterzeichnung in Kraft.
2. Ihre Bestimmungen gelten bis zum Abschluss einer neuen Betriebsvereinbarung weiter. Nach Eingang der Kündigung sind deshalb unverzüglich Verhandlungen über eine neue Betriebsvereinbarung aufzunehmen.

Für die Geschäftsleitung                              Mitarbeiter

______________________                          ________________________
Jeanette Spanier-Stark$vorlage$)
on conflict (art) do update set inhalt = excluded.inhalt, updated_at = now()
  where public.dokument_vorlagen.inhalt = '';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-189-vorlage-anlage', 'Dokumentvorlagen: Art Anlage zum Arbeitsvertrag, Texte Abmahnung und Alkohol-/Drogenverbot')
on conflict (name) do nothing;

notify pgrst, 'reload schema';

-- Kontrolle: erwartet 2 Zeilen (abmahnung, anlage_arbeitsvertrag) mit Textlaenge > 0
select art, char_length(inhalt) as zeichen from public.dokument_vorlagen where art in ('abmahnung', 'anlage_arbeitsvertrag') order by art;
