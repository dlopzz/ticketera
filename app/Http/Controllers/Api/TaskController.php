<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Task;
use App\Models\TimeEntry;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TaskController extends Controller
{
    public function index()
    {
        $tasks = Task::with('timeEntries')
            ->where('date', '>=', now()->subDays(6)->toDateString())
            ->orderBy('date', 'desc')
            ->get()
            ->map(fn($task) => $this->format($task));

        return response()->json($tasks);
    }

    public function store(Request $request)
    {
        $request->validate([
            'description'      => 'required|string|max:255',
            'date'             => 'required|date',
            'started_at'       => 'required|date',
            'ended_at'         => 'required|date',
            'duration_seconds' => 'required|integer|min:1',
            'estimated'        => 'nullable|string|max:10',
        ]);

        $date = Carbon::parse($request->date)->startOfDay();

        $task = Task::firstOrCreate(
            ['description' => $request->description, 'date' => $date],
            ['estimated'   => $request->estimated]
        );

        if ($request->estimated) {
            $task->estimated = $request->estimated;
            $task->save();
        }

        $task->timeEntries()->create([
            'started_at'       => $request->started_at,
            'ended_at'         => $request->ended_at,
            'duration_seconds' => $request->duration_seconds,
        ]);

        return response()->json($this->format($task->load('timeEntries')), 201);
    }

    public function show(Task $task)
    {
        $entries = $task->timeEntries->sortBy('started_at')->values();

        return response()->json([
            ...$this->format($task->load('timeEntries')),
            'intervals' => $entries->map(fn($e) => [
                'id'               => $e->id,
                'started_at'       => $e->started_at->format('H:i'),
                'ended_at'         => $e->ended_at->format('H:i'),
                'duration_seconds' => $e->duration_seconds,
            ]),
        ]);
    }

    public function update(Request $request, Task $task)
    {
        $request->validate([
            'description'              => 'required|string|max:255',
            'estimated'                => 'nullable|string|max:10',
            'intervals'                => 'sometimes|array',
            'intervals.*.id'           => 'required|integer',
            'intervals.*.started_at'   => 'required|date_format:H:i',
            'intervals.*.ended_at'     => 'required|date_format:H:i',
        ]);

        // Actualiza intervalos si vienen en el request
        if ($request->has('intervals')) {
            foreach ($request->intervals as $data) {
                $entry = TimeEntry::where('id', $data['id'])
                    ->where('task_id', $task->id)
                    ->first();

                if (! $entry) continue;

                $date  = $entry->started_at->toDateString();
                $start = Carbon::parse("{$date} {$data['started_at']}:00");
                $end   = Carbon::parse("{$date} {$data['ended_at']}:00");

                // Si terminó antes de empezar, cruzó la medianoche (solo si es estrictamente menor)
                if ($end->lt($start)) $end->addDay();

                $duration = max(60, abs($start->diffInSeconds($end)));

                $entry->update([
                    'started_at'       => $start,
                    'ended_at'         => $end,
                    'duration_seconds' => $duration,
                ]);
            }
        }

        // Renombrar con merge si ya existe otra tarea con ese nombre
        $existing = Task::where('description', $request->description)
            ->where('date', $task->date)
            ->where('id', '!=', $task->id)
            ->first();

        if ($existing) {
            $task->timeEntries()->update(['task_id' => $existing->id]);
            $task->delete();

            if ($request->estimated) {
                $existing->estimated = $request->estimated;
                $existing->save();
            }

            return response()->json($this->format($existing->load('timeEntries')));
        }

        $task->update([
            'description' => $request->description,
            'estimated'   => $request->estimated,
        ]);

        return response()->json($this->format($task->load('timeEntries')));
    }

    public function destroy(Task $task)
    {
        $task->delete();

        return response()->json(null, 204);
    }

    private function format(Task $task): array
    {
        $entries = $task->timeEntries->sortBy('started_at');

        return [
            'id'               => $task->id,
            'description'      => $task->description,
            'date'             => $task->date->toDateString(),
            'estimated'        => $task->estimated,
            'duration_seconds' => $entries->sum('duration_seconds'),
            'sessions'         => $entries->count(),
            'start_time'       => $entries->first()?->started_at->format('H:i'),
            'end_time'         => $entries->last()?->ended_at->format('H:i'),
        ];
    }

    public function report(Request $request)
    {
        $request->validate(['date' => 'required|date']);

        $tasks = Task::with('timeEntries')
            ->whereDate('date', $request->date)
            ->orderBy('id')
            ->get()
            ->map(fn($task) => [
                ...$this->format($task->load('timeEntries')),
                'intervals' => $task->timeEntries->sortBy('started_at')->values()->map(fn($e) => [
                    'started_at'       => $e->started_at->format('H:i'),
                    'ended_at'         => $e->ended_at->format('H:i'),
                    'duration_seconds' => $e->duration_seconds,
                ]),
            ]);

        return response()->json([
            'date'          => $request->date,
            'total_seconds' => $tasks->sum('duration_seconds'),
            'tasks'         => $tasks->values(),
        ]);
    }

    public function sync(Request $request)
    {
        $request->validate([
            'date'                              => 'required|date',
            'tasks'                             => 'required|array',
            'tasks.*.description'               => 'required|string|max:255',
            'tasks.*.estimated'                 => 'nullable|string|max:10',
            'tasks.*.intervals'                 => 'required|array',
            'tasks.*.intervals.*.startedAt'     => 'required|date',
            'tasks.*.intervals.*.endedAt'       => 'required|date',
            'tasks.*.intervals.*.durationSeconds' => 'required|integer|min:1',
        ]);

        DB::transaction(function () use ($request) {
            // Elimina el día completo (cascade borra time_entries)
            Task::where('date', $request->date)->delete();

            foreach ($request->tasks as $taskData) {
                $task = Task::create([
                    'description' => $taskData['description'],
                    'date'        => $request->date,
                    'estimated'   => $taskData['estimated'] ?? null,
                ]);

                foreach ($taskData['intervals'] as $interval) {
                    $task->timeEntries()->create([
                        'started_at'       => $interval['startedAt'],
                        'ended_at'         => $interval['endedAt'],
                        'duration_seconds' => $interval['durationSeconds'],
                    ]);
                }
            }
        });

        return response()->json(['synced' => count($request->tasks)]);
    }
}
