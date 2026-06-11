<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Task extends Model
{
    protected $fillable = ['description', 'date', 'estimated'];

    protected $casts = ['date' => 'date'];

    public function timeEntries()
    {
        return $this->hasMany(TimeEntry::class);
    }
}
